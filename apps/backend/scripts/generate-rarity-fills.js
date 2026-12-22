/*
 * Genera src/catalog/rarity-fills.data.ts: la rarità delle carte giapponesi e
 * cinesi (tradizionale) che le fonti del catalogo hanno senza.
 *
 *   node scripts/generate-rarity-fills.js
 *
 * Fonti (lette, mai eseguite): il repository dei dati di TCGdex
 * (github.com/tcgdex/cards-database, MIT) e quello di type-null
 * (github.com/type-null/PTCG-database, MIT, cartella data_jp, dal sito
 * ufficiale giapponese), entrambi nella cartella temporanea.
 *
 * - Giapponese, carte di TCGdex senza rarità (assente, vuota o "None"): il
 *   simbolo di type-null della carta con lo stesso codice di espansione, lo
 *   stesso numero e lo stesso nome giapponese. Sono soprattutto le carte oltre
 *   l'elenco principale (AR, SR, SAR, UR) delle espansioni normali.
 * - Cinese tradizionale, carte di TCGdex: TCGdex le descrive nello stesso file
 *   della giapponese, quindi vale la rarità trovata per quella.
 * - Cinese tradizionale, le altre (file di TCGdex solo in cinese e carte del
 *   supplemento: il sito taiwanese non indica la rarità): quella della carta
 *   giapponese con lo stesso codice e numero (il cinese tradizionale segue la
 *   numerazione giapponese), solo se PS e tipi coincidono e se nell'espansione
 *   coincidono per quasi tutte le carte.
 *
 * Le rarità si scrivono come simboli stampati (C, U, R, RR, AR, SR, SAR, UR…):
 * il catalogo le mostra con i nomi di TCGdex nelle espansioni di TCGdex (vedi
 * src/catalog/card-rarity.ts).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  TYPE_NULL_RARITY,
  ensureRepo,
  loadDataFile,
  numberKey,
  sameName,
} = require('./supplement-common');
const { DB_DIR, ensureTcgdexDatabase, readCards } = require('./tcgdex-database');

const OUT = path.join(__dirname, '..', 'src', 'catalog', 'rarity-fills.data.ts');
const TN_REPO = 'https://github.com/type-null/PTCG-database.git';
const TN_DIR = process.env.TYPE_NULL_DIR || path.join(os.tmpdir(), 'binder-type-null');
// Quota minima di carte con gli stessi PS e tipi perché un'espansione taiwanese
// prenda le rarità della giapponese con lo stesso codice.
const MIN_MATCH = 0.9;
const MIN_COMPARED = 5;

// Nome TCGdex → simbolo stampato, per le rarità giapponesi già su TCGdex.
const SYMBOL_OF = {
  common: 'C',
  uncommon: 'U',
  rare: 'R',
  'double rare': 'RR',
  'triple rare': 'RRR',
  'illustration rare': 'AR',
  'special illustration rare': 'SAR',
  'ultra rare': 'SR',
  'hyper rare': 'UR',
  'mega hyper rare': 'UR',
  'character rare': 'CHR',
  'character super rare': 'CSR',
  'shiny rare': 'S',
  'shiny ultra rare': 'SSR',
  'ace spec rare': 'ACE',
  'black white rare': 'BWR',
};

const missing = (value) => typeof value !== 'string' || !value.trim() || value.trim().toLowerCase() === 'none';
const code = (id) => String(id).toUpperCase().replace(/\s+/g, '');
const toNumber = (value) => (value === '' || value === null || value === undefined ? null : Number(value));
const sameTypes = (a, b) => [...a].sort().join(',') === [...b].sort().join(',');

/** type-null: cartella → numero → { nome, simbolo, PS, tipi }. */
function readTypeNull() {
  const root = path.join(TN_DIR, 'data_jp');
  const folders = new Map();
  for (const dir of fs.readdirSync(root)) {
    if (dir === 'no_set' || !fs.statSync(path.join(root, dir)).isDirectory()) continue;
    const cards = new Map();
    for (const file of fs.readdirSync(path.join(root, dir))) {
      const card = JSON.parse(fs.readFileSync(path.join(root, dir, file), 'utf8'));
      if (!card.number || !/\d/.test(card.number)) continue;
      // Come nel supplemento giapponese: "DPBP#269" → "DPBP269", "－ / 093" → "093".
      const localId = card.number.normalize('NFKC').replace(/[A-Z]+-P$/, '').replace(/[^A-Za-z0-9]/g, '');
      const key = numberKey(localId);
      if (!localId || cards.has(key)) continue;
      cards.set(key, {
        name: card.name,
        rarity: TYPE_NULL_RARITY[card.rarity] ?? '',
        hp: toNumber(card.hp),
        types: card.types_en ?? [],
      });
    }
    folders.set(code(dir), cards);
    // "SV2a-B" e simili: anche senza il suffisso.
    const bare = code(dir).replace(/-B$/, '');
    if (bare !== code(dir) && !folders.has(bare)) folders.set(bare, cards);
  }
  return folders;
}

function main() {
  ensureTcgdexDatabase();
  ensureRepo(TN_REPO, TN_DIR, { sparse: ['data_jp'], keep: Boolean(process.env.TYPE_NULL_DIR) });
  const asia = readCards(path.join(DB_DIR, 'data-asia'));
  const typeNull = readTypeNull();
  console.log(`TCGdex: ${asia.length} carte asiatiche; type-null: ${typeNull.size} cartelle`);

  const fills = { ja: new Map(), 'zh-tw': new Map() };
  const put = (lang, setId, localId, rarity) => {
    const set = fills[lang].get(setId) ?? new Map();
    set.set(localId, rarity);
    fills[lang].set(setId, set);
  };

  // Rarità giapponese nota per codice d'espansione e numero, con PS e tipi:
  // TCGdex, poi quella appena trovata da type-null, poi il supplemento.
  const japanese = new Map();
  const remember = (setId, localId, entry) => {
    const key = `${code(setId)}|${numberKey(localId)}`;
    if (!japanese.has(key) || (!japanese.get(key).rarity && entry.rarity)) japanese.set(key, entry);
  };

  // 1. Giapponese e cinese tradizionale di TCGdex.
  let jaFilled = 0;
  let zhFilled = 0;
  let nameMismatch = 0;
  for (const { setId, localId, card } of asia) {
    const nameJa = card.name?.ja;
    let rarity = missing(card.rarity) ? '' : (SYMBOL_OF[card.rarity.trim().toLowerCase()] ?? card.rarity.trim());
    if (!rarity && nameJa) {
      const theirs = typeNull.get(code(setId))?.get(numberKey(localId));
      if (theirs?.rarity) {
        if (sameName(theirs.name) === sameName(nameJa)) {
          rarity = theirs.rarity;
          put('ja', setId, localId, rarity);
          jaFilled++;
          if (card.name?.['zh-tw']) {
            put('zh-tw', setId, localId, rarity);
            zhFilled++;
          }
        } else {
          nameMismatch++;
        }
      }
    }
    if (nameJa) remember(setId, localId, { rarity, hp: toNumber(card.hp), types: card.types ?? [] });
  }
  console.log(`Giapponese (TCGdex): ${jaFilled} rarità da type-null; ${nameMismatch} numeri con un altro nome, saltati`);
  console.log(`Cinese tradizionale (TCGdex): ${zhFilled} rarità dalla carta giapponese`);

  const { JA_SUPPLEMENT_SETS } = loadDataFile('ja-supplement.data');
  for (const set of JA_SUPPLEMENT_SETS) {
    for (const row of set.cards.split('\n').filter(Boolean)) {
      const [localId, , , , rarity = '', hp = '', types = ''] = row.split('\t');
      remember(set.id, localId, { rarity: rarity.trim(), hp: toNumber(hp), types: types ? types.split(',') : [] });
    }
  }
  for (const [folder, cards] of typeNull) {
    for (const [key, card] of cards) {
      const entry = { rarity: card.rarity, hp: card.hp, types: card.types };
      const id = `${folder}|${key}`;
      if (!japanese.has(id) || (!japanese.get(id).rarity && entry.rarity)) japanese.set(id, entry);
    }
  }

  // 2. Cinese tradizionale ancora senza rarità (file di TCGdex solo in cinese e
  // carte del supplemento): la carta giapponese con lo stesso codice e numero.
  // L'espansione si confronta per intero, PS compresi delle carte che la rarità
  // ce l'hanno già.
  const { ZH_TW_SUPPLEMENT_SETS } = loadDataFile('zh-tw-supplement.data');
  const taiwanese = new Map(); // codice → [{ setId, localId, rarity, hp, types }]
  const addTaiwanese = (setId, card) => {
    const list = taiwanese.get(code(setId)) ?? [];
    list.push({ setId, ...card });
    taiwanese.set(code(setId), list);
  };
  for (const { setId, localId, card } of asia) {
    if (!card.name?.['zh-tw']) continue;
    const filled = fills['zh-tw'].get(setId)?.get(localId);
    addTaiwanese(setId, {
      localId,
      rarity: filled ?? (missing(card.rarity) ? '' : card.rarity),
      hp: toNumber(card.hp),
      types: card.types ?? [],
    });
  }
  for (const set of ZH_TW_SUPPLEMENT_SETS) {
    for (const row of set.cards.split('\n').filter(Boolean)) {
      const [localId, , , , rarity = '', hp = '', types = ''] = row.split('\t');
      addTaiwanese(set.id, { localId, rarity: missing(rarity) ? '' : rarity, hp: toNumber(hp), types: types ? types.split(',') : [] });
    }
  }
  let twinFilled = 0;
  const skipped = [];
  for (const [setCode, cards] of taiwanese) {
    let compared = 0;
    let matched = 0;
    const candidates = [];
    for (const ours of cards) {
      const twin = japanese.get(`${setCode}|${numberKey(ours.localId)}`);
      if (!twin) continue;
      // Pokémon: PS e tipi devono coincidere; allenatori ed energie non hanno PS.
      const comparable = ours.hp !== null && twin.hp !== null;
      const same = comparable
        ? ours.hp === twin.hp && (!ours.types.length || !twin.types.length || sameTypes(ours.types, twin.types))
        : ours.hp === null && twin.hp === null;
      if (comparable) {
        compared++;
        if (same) matched++;
      }
      if (!ours.rarity && same && twin.rarity) candidates.push([ours.setId, ours.localId, twin.rarity]);
    }
    if (candidates.length === 0) continue;
    if (compared < MIN_COMPARED || matched / compared < MIN_MATCH) {
      skipped.push(`${setCode} (${matched}/${compared})`);
      continue;
    }
    for (const [setId, localId, rarity] of candidates) put('zh-tw', setId, localId, rarity);
    twinFilled += candidates.length;
  }
  console.log(`Cinese tradizionale (carta giapponese gemella): ${twinFilled} rarità`);
  if (skipped.length) console.log(`  espansioni saltate (PS diversi dalla giapponese): ${skipped.join(', ')}`);

  const body = Object.entries(fills)
    .map(([lang, sets]) => {
      const lines = [...sets]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([setId, cards]) => {
          const rows = [...cards]
            .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
            .map(([localId, rarity]) => `${localId}\t${rarity}`)
            .join('\n');
          return `    ${JSON.stringify(setId)}: ${JSON.stringify(rows)},`;
        });
      return `  ${JSON.stringify(lang)}: {\n${lines.join('\n')}\n  },`;
    })
    .join('\n');
  fs.writeFileSync(
    OUT,
    `// File generato da scripts/generate-rarity-fills.js: non modificarlo a mano.
// Rarità delle carte giapponesi e cinesi (tradizionale) che le fonti del catalogo
// hanno senza: dai dati di TCGdex (github.com/tcgdex/cards-database) e di
// type-null (github.com/type-null/PTCG-database), entrambi con licenza MIT.
// Per lingua ed espansione, una riga per carta: numero, simbolo di rarità.

export const RARITY_FILLS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
${body}
};
`,
  );
  const total = [...Object.values(fills)].reduce((sum, sets) => sum + [...sets.values()].reduce((n, s) => n + s.size, 0), 0);
  console.log(`Scritto ${path.relative(process.cwd(), OUT)} (${Math.round(fs.statSync(OUT).size / 1024)} KB): ${total} rarità`);
}

main();
