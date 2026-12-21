/*
 * Genera src/catalog/zh-tw-supplement.data.ts: le carte in cinese tradizionale
 * (Taiwan e Hong Kong) che su TCGdex mancano, prese dal sito ufficiale
 * asia.pokemon-card.com/tw tramite il dataset aperto (MIT)
 * github.com/type-null/PTCG-database (cartella data_tc, una carta per file).
 *
 *   node scripts/generate-zh-tw-supplement.js
 *
 * Il repository viene clonato (solo data_tc) nella cartella temporanea, o letto
 * da TYPE_NULL_DIR se già presente.
 *
 * - Ogni cartella (codice dell'espansione, es. "SV2a F", "sval") si abbina
 *   all'espansione TCGdex con lo stesso codice (maiuscole, spazi e "F" finale
 *   a parte) o lo stesso nome; se TCGdex ha già carte, almeno metà dei numeri
 *   devono avere lo stesso nome. Delle espansioni abbinate si aggiungono solo
 *   i numeri che TCGdex non ha.
 * - Le altre cartelle diventano espansioni nuove; il nome inglese e l'ordine
 *   nell'elenco vengono dall'espansione giapponese con lo stesso codice.
 *   Il sito taiwanese non pubblica date: la data della giapponese serve solo a
 *   ordinare, non viene mostrata.
 * - Nomi inglesi delle carte: quelli della carta giapponese con lo stesso
 *   codice e numero (il cinese tradizionale segue la numerazione giapponese),
 *   se nell'espansione i nomi già noti dal dizionario coincidono.
 * - Immagini: quelle del sito ufficiale. Il sito non indica la rarità.
 * - Le carte che TCGdex ha senza immagine prendono quella ufficiale con lo
 *   stesso numero, se anche il nome coincide: vanno in
 *   src/catalog/zh-tw-official-images.data.ts.
 */
const os = require('os');
const path = require('path');
const fs = require('fs');
const {
  agreement,
  cleanLocalId,
  dictionaryName,
  englishKey,
  ensureRepo,
  japaneseCards,
  japaneseSetEnglishNames,
  loadDataFile,
  numberKey,
  quoted,
  sameName,
  tcgdexSets,
  writeSupplement,
} = require('./supplement-common');

const OUT = path.join(__dirname, '..', 'src', 'catalog', 'zh-tw-supplement.data.ts');
const IMAGES_OUT = path.join(__dirname, '..', 'src', 'catalog', 'zh-tw-official-images.data.ts');
const REPO = 'https://github.com/type-null/PTCG-database.git';
const TN_DIR = process.env.TYPE_NULL_DIR || path.join(os.tmpdir(), 'binder-type-null');
const IMAGES = 'https://asia.pokemon-card.com/tw/card-img/';
const MIN_AGREEMENT = 0.5;
// Nomi inglesi dalla gemella giapponese: quanti nomi noti devono coincidere.
const NAME_TWIN_AGREEMENT = 0.8;
const NAME_TWIN_MIN_CARDS = 5;

// "SV2a F" → "SV2A", "sval" → "SVAL", "SV9aF" → "SV9A".
const code = (value) => value.replace(/\s+/g, '').toUpperCase();
const codes = (dir) => [...new Set([code(dir), code(dir).replace(/F$/, '')])];

// Serie delle espansioni nuove che TCGdex in cinese non ha (ha solo S e SV).
const EXTRA_SERIES = [
  [/^(M\d|M-P|MBD|MBG|MC|MF|MJ|MT)/, { id: 'M', name: '超級進化' }],
  [/^(AC|AS|SM)/, { id: 'SM', name: '太陽&月亮' }],
];

function readTypeNull() {
  const root = path.join(TN_DIR, 'data_tc');
  const groups = [];
  for (const dir of fs.readdirSync(root).sort()) {
    // "001.json" prima di "001-2.json" (seconda stampa con lo stesso numero).
    const files = fs
      .readdirSync(path.join(root, dir))
      .sort((a, b) => a.length - b.length || a.localeCompare(b));
    const cards = new Map();
    let product = '';
    for (const file of files) {
      const card = JSON.parse(fs.readFileSync(path.join(root, dir, file), 'utf8'));
      product ||= card.set_full_name ?? '';
      const localId = cleanLocalId(card.number);
      if (!localId || !/\d/.test(localId) || cards.has(localId)) continue;
      cards.set(localId, {
        localId,
        // "<阿響的>凱羅斯": le parentesi angolari sono della fonte, non della carta.
        name: card.name.replace(/<([^<>]+)>/g, '$1'),
        image: card.img?.startsWith(IMAGES) ? card.img.slice(IMAGES.length) : '',
        rarity: '',
        hp: card.hp ?? '',
        types: card.types_en ?? [],
      });
    }
    if (cards.size > 0) {
      groups.push({ dir, product, cards: [...cards.values()].sort((a, b) => a.localId.localeCompare(b.localId, 'en', { numeric: true })) });
    }
  }
  return groups;
}

// "擴充包「眾星雲集組合篇」SET A" resta intero; "高級擴充包「超級進化夢想ex」" → il nome tra virgolette.
function setName(product, id) {
  const inner = /^[^「」]*「([^「」]+)」$/.exec(product.trim())?.[1];
  return inner ?? (product.trim() || id);
}

async function main() {
  ensureRepo(REPO, TN_DIR, { sparse: ['data_tc'], keep: Boolean(process.env.TYPE_NULL_DIR) });
  const [groups, tcgdex, japanese, japaneseByNumber] = await Promise.all([
    Promise.resolve(readTypeNull()),
    tcgdexSets('zh-tw'),
    tcgdexSets('ja'),
    japaneseCards(),
  ]);
  const englishNames = japaneseSetEnglishNames();
  const { JA_SUPPLEMENT_SETS } = loadDataFile('ja-supplement.data');
  const japaneseDates = new Map();
  for (const set of [...japanese, ...JA_SUPPLEMENT_SETS]) {
    if (set.releaseDate && !japaneseDates.has(code(set.id))) japaneseDates.set(code(set.id), set.releaseDate);
  }
  console.log(`type-null: ${groups.length} cartelle, TCGdex zh-tw: ${tcgdex.length} espansioni`);

  const series = new Map();
  for (const set of tcgdex) if (set.serie.id && !series.has(set.serie.id)) series.set(set.serie.id, set.serie);
  const serieOf = (id) => {
    if (/^SV/i.test(id)) return series.get('SV') ?? { id: 'SV', name: '朱&紫系列' };
    for (const [pattern, serie] of EXTRA_SERIES) if (pattern.test(id)) return serie;
    if (id.startsWith('S')) return series.get('S') ?? { id: 'S', name: '劍＆盾' };
    return { id: 'other', name: '其他' };
  };

  const targets = new Map();
  const unmatched = [];
  for (const group of groups) {
    const name = quoted(group.product) ?? group.product;
    let best = null;
    for (const set of tcgdex) {
      const byCode = codes(group.dir).includes(code(set.id));
      const byName = sameName(set.name) === sameName(name);
      if (!byCode && !byName) continue;
      const score = set.cards.length
        ? agreement(group.cards, new Map(set.cards.map((card) => [numberKey(card.localId), card])))
        : null;
      if (score !== null && score < MIN_AGREEMENT) continue;
      const rank = (score ?? 0) + (byCode ? 0.5 : 0) + (byName ? 0.25 : 0);
      if (!best || rank > best.rank) best = { set, rank };
    }
    if (best) {
      const target = targets.get(best.set.id) ?? { tcgdex: best.set, groups: [] };
      target.groups.push(group);
      targets.set(best.set.id, target);
    } else {
      unmatched.push(group);
    }
  }

  // Carte di TCGdex senza immagine: quella ufficiale, se numero e nome coincidono.
  const officialImages = {};
  let imaged = 0;
  let mismatched = 0;
  for (const [id, target] of targets) {
    const official = new Map();
    for (const group of target.groups) {
      for (const card of group.cards) if (!official.has(numberKey(card.localId))) official.set(numberKey(card.localId), card);
    }
    const entries = [];
    for (const card of target.tcgdex.cards) {
      if (card.image) continue;
      const match = official.get(numberKey(card.localId));
      if (!match?.image) continue;
      if (sameName(match.name) !== sameName(card.name)) {
        mismatched++;
        continue;
      }
      entries.push(`${card.localId}:${match.image}`);
    }
    if (entries.length) {
      officialImages[id] = entries.join(' ');
      imaged += entries.length;
    }
  }
  console.log(`Carte TCGdex senza immagine completate dal sito ufficiale: ${imaged} (nome diverso, saltate: ${mismatched})`);
  fs.writeFileSync(
    IMAGES_OUT,
    [
      '// File generato da scripts/generate-zh-tw-supplement.js: non modificarlo a mano.',
      '// Carte in cinese tradizionale che TCGdex ha senza immagine: l\'immagine del sito',
      '// ufficiale asia.pokemon-card.com/tw (numero:file), tramite',
      '// github.com/type-null/PTCG-database (MIT), solo se il nome coincide.',
      '',
      `export const ZH_TW_OFFICIAL_IMAGES: Readonly<Record<string, string>> = ${JSON.stringify(officialImages, null, 2)};`,
      '',
    ].join('\n'),
  );

  const output = [];
  let added = 0;
  for (const [id, target] of targets) {
    const known = new Set(target.tcgdex.cards.map((card) => numberKey(card.localId)));
    const cards = [];
    for (const group of target.groups) {
      for (const card of group.cards) {
        if (known.has(numberKey(card.localId))) continue;
        known.add(numberKey(card.localId));
        cards.push(card);
      }
    }
    if (cards.length === 0) continue;
    output.push({
      id,
      extendsTcgdex: true,
      name: target.tcgdex.name,
      releaseDate: target.tcgdex.releaseDate,
      serie: target.tcgdex.serie,
      limitless: null,
      imageBase: IMAGES,
      cards,
    });
    added += cards.length;
  }

  const tcgdexIds = new Set(tcgdex.map((set) => code(set.id)));
  for (const group of unmatched) {
    const twin = codes(group.dir).find((value) => englishNames.has(value) || japaneseDates.has(value));
    // La "F" finale è di type-null: con la gemella giapponese vale il codice ufficiale.
    let id = group.dir.replace(/\s+/g, '');
    if (twin && code(id) !== twin && code(id).replace(/F$/, '') === twin) id = id.slice(0, -1);
    if (tcgdexIds.has(code(id))) id = `${id}-tn`;
    const nameEn = twin && englishNames.get(twin);
    const sortDate = twin && japaneseDates.get(twin);
    output.push({
      id,
      extendsTcgdex: false,
      name: setName(group.product, id),
      ...(nameEn && { nameEn }),
      releaseDate: '',
      ...(sortDate && { sortDate }),
      serie: serieOf(id),
      limitless: null,
      imageBase: IMAGES,
      cards: group.cards,
    });
    added += group.cards.length;
  }

  // Nomi inglesi delle carte dalla gemella giapponese.
  const { ZH_ENGLISH_CARD_NAMES } = loadDataFile('english-names.data');
  const japaneseIds = new Map([...japaneseByNumber.keys()].map((id) => [code(id), id]));
  let named = 0;
  for (const entry of output) {
    const twinId = codes(entry.id.replace(/-tn$/, '')).map((value) => japaneseIds.get(value)).find(Boolean);
    const twin = twinId && japaneseByNumber.get(twinId);
    if (!twin) continue;
    let known = 0;
    let same = 0;
    for (const card of entry.cards) {
      const ours = dictionaryName(card.name, ZH_ENGLISH_CARD_NAMES);
      const theirs = twin.get(numberKey(card.localId))?.english;
      if (!ours || !theirs) continue;
      known++;
      if (englishKey(ours) === englishKey(theirs)) same++;
    }
    if (known < NAME_TWIN_MIN_CARDS || same / known < NAME_TWIN_AGREEMENT) continue;
    for (const card of entry.cards) {
      const english = twin.get(numberKey(card.localId))?.english;
      if (english) {
        card.nameEn = english;
        named++;
      }
    }
  }
  console.log(`Carte con nome inglese dalla gemella giapponese: ${named}`);

  output.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  console.log(
    `Espansioni TCGdex completate: ${output.filter((e) => e.extendsTcgdex).length}, ` +
      `nuove: ${output.filter((e) => !e.extendsTcgdex).length}, carte aggiunte: ${added}, ` +
      `nuove con nome inglese: ${output.filter((e) => e.nameEn).length}`,
  );
  writeSupplement(OUT, {
    header: [
      'File generato da scripts/generate-zh-tw-supplement.js: non modificarlo a mano.',
      'Carte in cinese tradizionale che mancano su TCGdex, dal sito ufficiale',
      'asia.pokemon-card.com/tw tramite github.com/type-null/PTCG-database (MIT).',
    ],
    constant: 'ZH_TW_SUPPLEMENT_SETS',
    sets: output,
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
