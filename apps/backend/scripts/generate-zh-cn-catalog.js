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
 *   le rarità base, che hanno la stessa illustrazione.
 * - Ancora senza immagine (soprattutto le rare speciali, numerate a parte):
 *   la scansione ufficiale giapponese (pokemon-card.com, tramite il dataset
 *   MIT github.com/type-null/PTCG-database) della carta con lo stesso nome
 *   inglese, la stessa rarità e della stessa era, se l'illustratore è uno solo.
 *   Con illustratori diversi decide l'espansione giapponese da cui vengono le
 *   altre carte dell'espansione cinese; se resta il dubbio, nessuna immagine.
 * - L'ordine è quello del dataset (dalle più recenti).
 */
const os = require('os');
const path = require('path');
const fs = require('fs');
const {
  cleanLocalId,
  dictionaryName,
  englishKey,
  ensureRepo,
  japaneseCards,
  japaneseSetEnglishNames,
  loadDataFile,
  numberKey,
  tcgdexSets,
  writeSupplement,
} = require('./supplement-common');

const OUT = path.join(__dirname, '..', 'src', 'catalog', 'zh-cn-catalog.data.ts');
const REPO = 'https://github.com/zsjy947/PTCG-card-data.git';
const DATA_DIR = process.env.ZH_CN_DATA_DIR || path.join(os.tmpdir(), 'binder-zh-cn-data');
const TYPE_NULL_REPO = 'https://github.com/type-null/PTCG-database.git';
const TYPE_NULL_DIR = process.env.TYPE_NULL_DIR || path.join(os.tmpdir(), 'binder-type-null');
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

// Era di un'espansione cinese ("CSV…" Scarlatto e Violetto, "CS…" Spada e
// Scudo, "CSM…" Sole e Luna) e di una giapponese.
const chineseEra = (id) => (/^(CSV|151C|CBB|30th)/.test(id) ? 'SV' : /^CSM/.test(id) ? 'SM' : /^CS/.test(id) ? 'S' : '');
const japaneseEra = (id) => (/^(SV|M\d|M-P)/.test(id) ? 'SV' : /^SM/.test(id) ? 'SM' : /^S(\d|-P|[A-Z])/.test(id) ? 'S' : '');
// "rare_sr_c" → "SR", "rare_s_2" → "S", "rare_sar" → "SAR".
const japaneseRarity = (value) =>
  value ? value.replace(/^rare_/, '').replace(/_(c|2)$/, '').replace(/2$/, '').toUpperCase() : '';

// Carte giapponesi del sito ufficiale per era, nome inglese e rarità.
function officialJapaneseCards() {
  const { JA_ENGLISH_CARD_NAMES } = loadDataFile('english-names.data');
  const root = path.join(TYPE_NULL_DIR, 'data_jp');
  const byKey = new Map();
  for (const dir of fs.readdirSync(root)) {
    for (const file of fs.readdirSync(path.join(root, dir))) {
      const card = JSON.parse(fs.readFileSync(path.join(root, dir, file), 'utf8'));
      const era = japaneseEra(card.set_name ?? '');
      const english = dictionaryName(card.name.replace(/<([^<>]+)>/g, '$1'), JA_ENGLISH_CARD_NAMES);
      if (!era || !english || !card.img?.startsWith('https://www.pokemon-card.com/')) continue;
      const key = `${era}|${englishKey(english)}|${japaneseRarity(card.rarity)}`;
      const list = byKey.get(key) ?? [];
      list.push({ set: card.set_name, image: card.img, author: (card.author ?? []).join(', ') });
      byKey.set(key, list);
    }
  }
  return byKey;
}

/** Immagini ufficiali giapponesi per le carte rimaste senza (vedi in cima). */
function addOfficialImages(output, official) {
  let unique = 0;
  let resolved = 0;
  for (const entry of output) {
    const era = chineseEra(entry.id);
    if (!era) continue;
    const pending = [];
    const votes = new Map();
    for (const card of entry.cards) {
      if (card.image || !card.nameEn) continue;
      const candidates = official.get(`${era}|${englishKey(card.nameEn)}|${card.rarity}`);
      if (!candidates) continue;
      if (new Set(candidates.map((c) => c.author)).size === 1) {
        card.image = candidates[0].image;
        unique++;
        for (const set of new Set(candidates.map((c) => c.set))) votes.set(set, (votes.get(set) ?? 0) + 1);
      } else {
        pending.push({ card, candidates });
      }
    }
    // Illustratori diversi: solo le espansioni giapponesi già "votate" da almeno due carte.
    for (const { card, candidates } of pending) {
      const likely = candidates.filter((c) => (votes.get(c.set) ?? 0) >= 2);
      if (likely.length && new Set(likely.map((c) => c.author)).size === 1) {
        card.image = likely[0].image;
        resolved++;
      }
    }
  }
  return { unique, resolved };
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

  ensureRepo(TYPE_NULL_REPO, TYPE_NULL_DIR, { sparse: ['data_jp'], keep: Boolean(process.env.TYPE_NULL_DIR) });
  const official = addOfficialImages(output, officialJapaneseCards());
  console.log(
    `Immagini ufficiali giapponesi per le carte rimaste senza: ${official.unique} con un solo illustratore, ` +
      `${official.resolved} decise dall'espansione giapponese di origine`,
  );
  console.log(
    `Espansioni: ${output.length} (con gemella giapponese: ${stats.twins}, con nome inglese: ` +
      `${output.filter((set) => set.nameEn).length}); carte: ${stats.cards}, immagine giapponese: ` +
      `${stats.japanese}, internazionale: ${stats.international}`,
  );
  writeSupplement(OUT, {
    header: [
      'File generato da scripts/generate-zh-cn-catalog.js: non modificarlo a mano.',
      'Catalogo in cinese semplificato dal dataset CC0 github.com/zsjy947/PTCG-card-data;',
      'immagini della stessa carta giapponese, o internazionale per le rarità base;',
      'per le altre, la scansione ufficiale giapponese con stesso nome, rarità e illustratore unico.',
    ],
    constant: 'ZH_CN_CATALOG_SETS',
    sets: output,
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
