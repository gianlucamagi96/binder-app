/*
 * Genera src/catalog/card-attributes.data.ts: gli attributi di ogni carta che
 * servono ai tag di ricerca (categoria, tipi, stadio, meccanica, rarità,
 * Pokédex, illustratore, regolamento, varianti), dal repository dei dati di
 * TCGdex github.com/tcgdex/cards-database (licenza MIT).
 *
 *   node scripts/generate-card-attributes.js
 *
 * Il repository viene clonato (solo data e data-asia) nella cartella
 * temporanea, o letto da TCGDEX_DB_DIR se già presente.
 *
 * I file delle carte sono moduli TypeScript: non si eseguono. Il parser di
 * TypeScript ne produce l'albero sintattico e se ne prendono solo i valori
 * letterali (stringhe, numeri, liste, oggetti).
 *
 * - data (inglese e italiano, stessi id) → gruppo "intl"; la serie Pokémon
 *   TCG Pocket è esclusa, come nel catalogo.
 * - data-asia (giapponese e cinese tradizionale, stessi id) → gruppo "asia".
 *   Le carte senza numero di Pokédex lo prendono da un'altra carta con lo
 *   stesso nome giapponese.
 * - cinese semplificato (catalogo locale) → gruppo "zh-cn": gli attributi
 *   della carta gemella indicata nel catalogo (giapponese "J…" o TCGdex
 *   "T<lingua>/…"); rarità e tipi restano quelli del catalogo.
 * - SPECIES_DEX: nome inglese della specie → numero di Pokédex, per le carte
 *   senza attributi (supplementi), riconosciute dal nome inglese.
 */
const os = require('os');
const path = require('path');
const fs = require('fs');
const ts = require('typescript');
const { ensureRepo, loadDataFile } = require('./supplement-common');

const OUT = path.join(__dirname, '..', 'src', 'catalog', 'card-attributes.data.ts');
const REPO = 'https://github.com/tcgdex/cards-database.git';
const DB_DIR = process.env.TCGDEX_DB_DIR || path.join(os.tmpdir(), 'binder-tcgdex-db');
const EXCLUDED_SERIES = new Set(['Pokémon TCG Pocket']);

const CATEGORY = {
  Supporter: 'S',
  Item: 'I',
  Tool: 'T',
  Stadium: 'D',
  'Technical Machine': 'M',
  "Rocket's Secret Machine": 'I',
};
const TYPE = {
  Grass: 'G',
  Fire: 'R',
  Water: 'W',
  Lightning: 'L',
  Psychic: 'P',
  Fighting: 'F',
  Darkness: 'D',
  Metal: 'M',
  Fairy: 'Y',
  Dragon: 'N',
  Colorless: 'C',
};
const STAGE = {
  Basic: 'B',
  Stage1: '1',
  Stage2: '2',
  VMAX: 'X',
  VSTAR: 'S',
  MEGA: 'M',
  'LEVEL-UP': 'L',
  BREAK: 'K',
  'V-UNION': 'U',
  RESTORED: 'R',
  Baby: 'b',
};
const SUFFIX = { ex: 'e', EX: 'E', V: 'V', GX: 'G', 'TAG TEAM-GX': 'T', SP: 's', Prime: 'p', Legend: 'l' };
const VARIANT = { normal: 'n', reverse: 'r', holo: 'h', firstEdition: 'f' };
// Varianti nel formato a elenco: { type, subtype, stamp: [...], foil }.
const FOIL = { pokeball: 'b', masterball: 'm', cosmos: 'c', 'cracked-ice': 'i' };

/** Codici delle varianti: oggetto { holo: true, … } o elenco [{ type: 'holo', … }]. */
function variantCodes(variants) {
  const codes = new Set();
  if (Array.isArray(variants)) {
    for (const variant of variants) {
      if (!variant || typeof variant !== 'object') continue;
      if (VARIANT[variant.type]) codes.add(VARIANT[variant.type]);
      if (variant.subtype === 'shadowless') codes.add('w');
      if (FOIL[variant.foil]) codes.add(FOIL[variant.foil]);
      for (const stamp of Array.isArray(variant.stamp) ? variant.stamp : []) {
        if (/^1st[- ]edition$/i.test(stamp)) codes.add('f');
      }
    }
  } else if (variants && typeof variants === 'object') {
    for (const [key, code] of Object.entries(VARIANT)) if (variants[key] === true) codes.add(code);
  }
  return [...codes].join('');
}

function literal(node) {
  if (!node) return undefined;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal);
  if (ts.isObjectLiteralExpression(node)) {
    const out = {};
    for (const prop of node.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const key = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : null;
      if (key) out[key] = literal(prop.initializer);
    }
    return out;
  }
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) return literal(node.expression);
  return undefined;
}

/** L'oggetto principale di un file: la prima variabile inizializzata con un oggetto letterale. */
function mainObject(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) {
      if (decl.initializer && ts.isObjectLiteralExpression(decl.initializer)) return literal(decl.initializer);
    }
  }
  return null;
}

/** Tutte le carte di una cartella dati: { setId, localId, card }. */
function readCards(root) {
  const cards = [];
  const setIds = new Map();
  for (const serie of fs.readdirSync(root, { withFileTypes: true })) {
    if (!serie.isDirectory() || EXCLUDED_SERIES.has(serie.name)) continue;
    const serieDir = path.join(root, serie.name);
    for (const set of fs.readdirSync(serieDir, { withFileTypes: true })) {
      if (!set.isDirectory()) continue;
      const setFile = path.join(serieDir, `${set.name}.ts`);
      if (!setIds.has(setFile)) setIds.set(setFile, fs.existsSync(setFile) ? (mainObject(setFile)?.id ?? null) : null);
      const setId = setIds.get(setFile);
      if (!setId) continue;
      const setDir = path.join(serieDir, set.name);
      for (const file of fs.readdirSync(setDir)) {
        if (!file.endsWith('.ts')) continue;
        const card = mainObject(path.join(setDir, file));
        if (card) cards.push({ setId, localId: decodeURIComponent(file.slice(0, -3)), card });
      }
    }
  }
  return cards;
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');

class Dictionary {
  constructor() {
    this.values = [];
    this.indexes = new Map();
  }
  index(value) {
    if (!value) return '';
    if (!this.indexes.has(value)) {
      this.indexes.set(value, this.values.length);
      this.values.push(value);
    }
    return String(this.indexes.get(value));
  }
}

const illustrators = new Dictionary();
const rarities = new Dictionary();

/** Attributi compatti: categoria|tipi|stadio|suffisso|rarità|pokédex|illustratore|regolamento|varianti. */
function encode(card, overrides = {}) {
  const category =
    card.category === 'Pokemon'
      ? 'P'
      : card.category === 'Trainer'
        ? (CATEGORY[card.trainerType] ?? 'A')
        : card.category === 'Energy'
          ? card.energyType === 'Special'
            ? 'X'
            : 'E'
          : '';
  const types = (overrides.types ?? card.types ?? []).map((type) => TYPE[type] ?? '').join('');
  const rarity = overrides.rarity ?? (text(card.rarity) === 'None' ? '' : text(card.rarity));
  const dex = (card.dexId ?? []).filter((id) => Number.isInteger(id) && id > 0).join(',');
  const variants = variantCodes(card.variants);
  const regulation = text(card.regulationMark).toUpperCase();
  return [
    category,
    types,
    STAGE[card.stage] ?? '',
    SUFFIX[card.suffix] ?? '',
    rarities.index(rarity),
    dex,
    illustrators.index(text(card.illustrator)),
    regulation === 'NONE' ? '' : regulation,
    variants,
  ]
    .join('|')
    .replace(/\|+$/, '');
}

function group(cards, encodeCard) {
  const out = {};
  for (const entry of cards) {
    const line = `${entry.localId}|${encodeCard(entry)}`;
    (out[entry.setId] ??= []).push(line);
  }
  return Object.fromEntries(Object.entries(out).map(([setId, lines]) => [setId, lines.join('\n')]));
}

function main() {
  ensureRepo(REPO, DB_DIR, { sparse: ['data', 'data-asia'] });
  const intl = readCards(path.join(DB_DIR, 'data'));
  const asia = readCards(path.join(DB_DIR, 'data-asia'));
  console.log(`Carte lette: ${intl.length} internazionali, ${asia.length} asiatiche`);

  // Pokédex delle carte asiatiche che non lo indicano: dal nome giapponese.
  const dexByJapaneseName = new Map();
  for (const { card } of asia) {
    if (card.dexId?.length && card.name?.ja) dexByJapaneseName.set(card.name.ja, card.dexId);
  }
  let filled = 0;
  for (const { card } of asia) {
    if (card.category === 'Pokemon' && !card.dexId?.length && dexByJapaneseName.has(card.name?.ja)) {
      card.dexId = dexByJapaneseName.get(card.name.ja);
      filled++;
    }
  }
  console.log(`Pokédex ricavato dal nome giapponese per ${filled} carte asiatiche`);

  // Specie: nome inglese esatto della carta con un solo Pokédex ("Pikachu" → 25).
  const species = {};
  for (const { card } of intl) {
    const name = text(card.name?.en);
    if (card.dexId?.length === 1 && /^[A-Za-z][A-Za-z .:'é♀♂-]*$/.test(name) && !/\b(ex|EX|GX|V|VMAX|VSTAR)$/.test(name)) {
      const key = name.toLowerCase();
      species[key] ??= card.dexId[0];
    }
  }

  const intlByKey = new Map(intl.map((entry) => [`${entry.setId}-${entry.localId}`, entry.card]));
  const asiaByKey = new Map(asia.map((entry) => [`${entry.setId}-${entry.localId}`, entry.card]));

  // Cinese semplificato: la carta gemella del catalogo, con rarità e tipi del catalogo.
  const { ZH_CN_CATALOG_SETS } = loadDataFile('zh-cn-catalog.data');
  const zhCn = [];
  let twins = 0;
  for (const set of ZH_CN_CATALOG_SETS) {
    for (const row of set.cards.split('\n').filter(Boolean)) {
      const [localId, , , image = '', rarity = '', , types = ''] = row.split('\t');
      let twin = null;
      const japanese = /^J(.+)$/.exec(image);
      const tcgdex = /^T([a-z-]+)\/[^/]+\/([^/]+)\/([^/]+)$/.exec(image);
      if (japanese) twin = asiaByKey.get(japanese[1]);
      else if (tcgdex) twin = (tcgdex[1] === 'en' ? intlByKey : asiaByKey).get(`${tcgdex[2]}-${tcgdex[3]}`);
      if (!twin) continue;
      twins++;
      zhCn.push({
        setId: set.id,
        localId,
        card: twin,
        overrides: { rarity: rarity.trim() || undefined, types: types ? types.split(',') : undefined },
      });
    }
  }
  console.log(`Cinese semplificato: ${twins} carte con la gemella`);

  const attributes = {
    intl: group(intl, ({ card }) => encode(card)),
    asia: group(asia, ({ card }) => encode(card)),
    'zh-cn': group(zhCn, ({ card, overrides }) => encode(card, overrides)),
  };

  const json = (value) => JSON.stringify(value);
  const groups = Object.entries(attributes)
    .map(
      ([name, sets]) =>
        `  ${json(name)}: {\n${Object.entries(sets)
          .map(([setId, lines]) => `    ${json(setId)}: ${json(lines)},`)
          .join('\n')}\n  },`,
    )
    .join('\n');
  fs.writeFileSync(
    OUT,
    `// File generato da scripts/generate-card-attributes.js: non modificarlo a mano.
// Attributi delle carte per i tag di ricerca, dal repository dei dati di TCGdex
// (github.com/tcgdex/cards-database, licenza MIT). Per espansione, una riga per
// carta: numero|categoria|tipi|stadio|suffisso|rarità|pokédex|illustratore|regolamento|varianti
// (rarità e illustratore sono indici nei rispettivi elenchi). Codici in card-tags.ts.

export const CARD_RARITIES: readonly string[] = ${json(rarities.values)};

export const CARD_ILLUSTRATORS: readonly string[] = ${json(illustrators.values)};

/** Nome inglese della specie (minuscolo) → numero di Pokédex. */
export const SPECIES_DEX: Readonly<Record<string, number>> = ${json(species)};

export const CARD_ATTRIBUTES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
${groups}
};
`,
  );
  const size = fs.statSync(OUT).size;
  console.log(
    `Scritto ${path.relative(process.cwd(), OUT)} (${Math.round(size / 1024)} KB): ${rarities.values.length} rarità, ${illustrators.values.length} illustratori, ${Object.keys(species).length} specie`,
  );
}

main();
