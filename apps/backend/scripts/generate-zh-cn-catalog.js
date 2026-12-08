/*
 * Genera src/catalog/zh-cn-catalog.data.ts: il catalogo in cinese semplificato
 * (Cina continentale), che TCGdex non ha, dal dataset aperto (CC0)
 * github.com/zsjy947/PTCG-card-data (fonte: tcg.mik.moe).
 *
 *   node scripts/generate-zh-cn-catalog.js
 *
 * Il repository viene clonato nella cartella temporanea, o letto da
 * ZH_CN_DATA_DIR se già presente.
 *
 * - Il dataset dà per ogni carta nome cinese, numero, rarità, nome inglese e la
 *   carta internazionale equivalente (stesso effetto, non sempre la stessa
 *   illustrazione: le rare alternative rimandano alla carta base). Niente
 *   immagini, PS, tipi o date.
 * - Le espansioni cinesi seguono la numerazione giapponese: l'espansione
 *   giapponese gemella è quella in cui gli stessi numeri hanno lo stesso nome
 *   inglese. Da lì vengono il nome inglese dell'espansione e l'immagine (stessa
 *   stampa, testo in giapponese).
 * - Senza gemella giapponese, l'immagine della carta internazionale solo per
 *   le rarità base, che hanno la stessa illustrazione; altrimenti nessuna.
 * - L'ordine è quello del dataset (dalle più recenti).
 */
const os = require('os');
const path = require('path');
const fs = require('fs');
const {
  cleanLocalId,
  englishKey,
  ensureRepo,
  japaneseCards,
  japaneseSetEnglishNames,
  numberKey,
  tcgdexSets,
  writeSupplement,
} = require('./supplement-common');

const OUT = path.join(__dirname, '..', 'src', 'catalog', 'zh-cn-catalog.data.ts');
const REPO = 'https://github.com/zsjy947/PTCG-card-data.git';
const DATA_DIR = process.env.ZH_CN_DATA_DIR || path.join(os.tmpdir(), 'binder-zh-cn-data');
const TCGDEX_ASSETS_ROOT = 'https://assets.tcgdex.net/';
// Sigle internazionali che TCGdex non ha tra le abbreviazioni.
const CODE_ALIASES = { SP: 'swshp' };
// Quota di carte con lo stesso nome inglese allo stesso numero per dire che
// un'espansione giapponese è la gemella; sopra la seconda soglia valgono anche
// le carte di cui non si conosce il nome inglese giapponese.
const MIN_TWIN_AGREEMENT = 0.6;
// Con pochissime carte l'accordo non dice nulla (una "Pikachu" c'è ovunque).
const MIN_TWIN_CARDS = 5;
const TRUSTED_TWIN_AGREEMENT = 0.85;
// Rarità con l'illustrazione della carta base (l'internazionale equivalente).
const BASE_RARITIES = new Set(['', 'C', 'U', 'R', 'RR', 'RRR', '●', '◆', '★']);

const SERIES = {
  Mega: 'M',
  'Scarlet & Violet': 'SV',
  'Sword & Shield': 'S',
  'Sun & Moon': 'SM',
};
// "无标记" = nessun simbolo di rarità stampato.
const rarityOf = (value) => (value && value !== '无标记' ? value : '');

function readDataset() {
  const root = path.join(DATA_DIR, 'data');
  const index = JSON.parse(fs.readFileSync(path.join(root, 'sets_index.json'), 'utf8'));
  const sets = [];
  for (const entry of index) {
    const file = path.join(root, 'cards', `${entry.id}.json`);
    if (!fs.existsSync(file)) continue;
    const cards = new Map();
    for (const card of JSON.parse(fs.readFileSync(file, 'utf8'))) {
      const localId = cleanLocalId(card.cardIndex);
      // Le energie base compaiono più volte con lo stesso numero.
      if (!localId || cards.has(localId)) continue;
      cards.set(localId, { ...card, localId });
    }
    if (cards.size > 0) sets.push({ ...entry, cards: [...cards.values()] });
  }
  return sets;
}

// Espansione giapponese con più numeri dallo stesso nome inglese.
function findTwin(cards, japanese) {
  let best = null;
  for (const [setId, theirs] of japanese) {
    let same = 0;
    for (const card of cards) {
      const english = theirs.get(numberKey(card.localId))?.english;
      if (english && englishKey(english) === englishKey(card.nameEn)) same++;
    }
    const score = same / cards.length;
    if (same < MIN_TWIN_CARDS) continue;
    if (score >= MIN_TWIN_AGREEMENT && (!best || score > best.score)) best = { setId, cards: theirs, score };
  }
  return best;
}

async function main() {
  ensureRepo(REPO, DATA_DIR, { keep: Boolean(process.env.ZH_CN_DATA_DIR) });
  const sets = readDataset();
  const [english, japanese] = await Promise.all([tcgdexSets('en'), japaneseCards()]);
  const japaneseNames = japaneseSetEnglishNames();
  console.log(
    `zsjy947: ${sets.length} espansioni, TCGdex en: ${english.length}, giapponesi: ${japanese.size}`,
  );

  // Sigla internazionale ("BLK") → immagini TCGdex per numero.
  const byCode = new Map();
  for (const set of english) {
    const images = new Map();
    for (const card of set.cards) {
      if (!card.image?.startsWith(TCGDEX_ASSETS_ROOT)) continue;
      const path = card.image.slice(TCGDEX_ASSETS_ROOT.length);
      images.set(numberKey(card.localId), path);
      // Promo "SWSH250": anche solo il numero.
      const digits = /^[A-Za-z]+(\d+)$/.exec(card.localId)?.[1];
      if (digits && !images.has(numberKey(digits))) images.set(numberKey(digits), path);
    }
    if (set.abbreviation) byCode.set(set.abbreviation.toUpperCase(), images);
    byCode.set(set.id.toUpperCase(), images);
  }
  for (const [code, id] of Object.entries(CODE_ALIASES)) {
    const images = byCode.get(id.toUpperCase());
    if (images) byCode.set(code, images);
  }

  const stats = { cards: 0, japanese: 0, international: 0, twins: 0 };
  const output = sets.map((entry) => {
    const twin = findTwin(entry.cards, japanese);
    if (twin) stats.twins++;
    const cards = entry.cards.map((card) => {
      stats.cards++;
      const rarity = rarityOf(card.rarity);
      let image = '';
      const theirs = twin?.cards.get(numberKey(card.localId));
      const sameCard =
        theirs?.image &&
        (theirs.english
          ? englishKey(theirs.english) === englishKey(card.nameEn)
          : twin.score >= TRUSTED_TWIN_AGREEMENT);
      if (sameCard) {
        image = theirs.image;
        stats.japanese++;
      } else if (BASE_RARITIES.has(rarity) && card.setCodeEn) {
        const path = byCode.get(card.setCodeEn.toUpperCase())?.get(numberKey(card.cardIndexEn));
        if (path) {
          image = `T${path}`;
          stats.international++;
        }
      }
      return {
        localId: card.localId,
        name: card.cardName,
        nameEn: card.nameEn || '',
        image,
        rarity,
        hp: '',
        types: [],
      };
    });
    const nameEn = twin && japaneseNames.get(twin.setId.toUpperCase());
    return {
      id: entry.id,
      extendsTcgdex: false,
      name: entry.name,
      ...(nameEn && { nameEn }),
      releaseDate: '',
      serie: { id: SERIES[entry.series] ?? 'other', name: entry.seriesZh || '其他' },
      ...(twin && { japaneseTwin: twin.setId }),
      limitless: null,
      cards,
    };
  });

  console.log(
    `Espansioni: ${output.length} (con gemella giapponese: ${stats.twins}, con nome inglese: ` +
      `${output.filter((set) => set.nameEn).length}); carte: ${stats.cards}, immagine giapponese: ` +
      `${stats.japanese}, internazionale: ${stats.international}`,
  );
  writeSupplement(OUT, {
    header: [
      'File generato da scripts/generate-zh-cn-catalog.js: non modificarlo a mano.',
      'Catalogo in cinese semplificato dal dataset CC0 github.com/zsjy947/PTCG-card-data;',
      'immagini della stessa carta giapponese, o internazionale per le rarità base.',
    ],
    constant: 'ZH_CN_CATALOG_SETS',
    sets: output,
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
