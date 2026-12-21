/*
 * Genera src/catalog/pokecottage-images.data.ts: per le carte del catalogo in
 * cinese semplificato senza immagine, l'indirizzo della scansione cinese
 * pubblicata da PokéCottage (pokecottage.com).
 *
 *   node scripts/generate-pokecottage-images.js
 *
 * Solo indirizzi, niente copie: i termini del sito permettono l'uso personale
 * ma vietano di riprodurre o ridistribuire le immagini, quindi le carica il
 * browser direttamente dalle CDN del sito, come le scansioni italiane di
 * PokiFrame. Va tolto se l'app diventa pubblica o commerciale.
 * Lo script legge solo testo (dati e pagine HTML), una richiesta alla volta;
 * con POKECOTTAGE_DIR legge invece i file già salvati con lo stesso nome.
 *
 * - Gem Pack VOL.1–7 (CBB1C–CBB7C): i dati delle guide ai master set
 *   (pokecottagecdn.com/mastersets/data/<set>-data.js). Ogni carta ha gruppo e
 *   posizione ("01 07/09" = numero di catalogo "0107") e il nome inglese, che
 *   deve coincidere con il nostro (accenti e ordine delle parole a parte); se
 *   da noi il nome inglese manca, deve coincidere la rarità. Il set si scarta
 *   se il numero di carte differisce o se una carta non torna. La rarità non
 *   vale per Allenatori ed Energie: lì PokéCottage indica la variante olografica.
 * - Collect 151 (151C-*): dalle liste visuali dei set, dove il nome del file
 *   porta il numero ("191:151_…"); valgono solo le carte senza varianti di
 *   bilanciamento (-pokeball, -masterball).
 */
const path = require('path');
const fs = require('fs');
const { loadDataFile } = require('./supplement-common');

const OUT = path.join(__dirname, '..', 'src', 'catalog', 'pokecottage-images.data.ts');
const MASTERSET_DATA = 'https://pokecottagecdn.com/mastersets/data/';
const CARD_LISTS = 'https://pokecottage.com/chinese-sets/';
const LOCAL_DIR = process.env.POKECOTTAGE_DIR;
// Prefissi delle immagini: il file dati li toglie, card-images.ts li rimette.
const MASTERSET_IMAGES = 'https://pokecottagecdn.com/mastersets/images/cards/';
const SQUARESPACE_IMAGES = 'https://images.squarespace-cdn.com/content/';

const GEM_PACKS = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ setId: `CBB${n}C`, file: `scn_cbb${n}-gem-pack-vol-${n}-data.js` }));
const COLLECT_151 = [
  { setId: '151C-LV', page: 'collect-151-journey' },
  { setId: '151C-WANG', page: 'collect-151-hope' },
  { setId: '151C-JING', page: 'collect-151-surprise' },
  { setId: '151C-JU', page: 'collect-151-gathering' },
];
const RARITY = { '●': 'Common', '◆': 'Uncommon', '★': 'Rare', '★★': 'Double Rare' };

async function download(url, localName) {
  if (LOCAL_DIR) return fs.readFileSync(path.join(LOCAL_DIR, localName), 'utf8');
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (binder catalog script)' } });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

function catalogRows(sets, setId) {
  const set = sets.find((s) => s.id === setId);
  if (!set) throw new Error(`${setId} non è nel catalogo`);
  return set.cards
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [localId, , nameEn, image, rarity] = line.split('\t');
      return { localId, nameEn, image, rarity };
    });
}

// "Poké Ball" = "Poke Ball", "Castform Sunny Form" = "Sunny Form Castform".
const nameKey = (name) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .sort()
    .join(' ');

/** Base dell'immagine, senza "__large.webp" né estensione: card-images.ts aggiunge "__thumb.webp" o "__large.webp". */
function mastersetImageBase(url) {
  const clean = url.split('?')[0];
  if (!clean.startsWith(MASTERSET_IMAGES)) return null;
  const base = clean.slice(MASTERSET_IMAGES.length).replace(/(__large\.webp|\.png|\.jpe?g)$/i, '');
  return base === clean.slice(MASTERSET_IMAGES.length) ? null : base;
}

function gemPackImages(rows, source, label) {
  const cards = JSON.parse(source.slice(source.indexOf('= {') + 2).replace(/;\s*$/, '')).cards;
  if (rows.length !== cards.length) {
    console.warn(`${label}: ${cards.length} carte su PokéCottage, ${rows.length} nel catalogo: scartato`);
    return null;
  }
  const byLocalId = new Map(rows.map((row) => [row.localId, row]));
  const problems = [];
  const pairs = [];
  for (const card of cards) {
    const match = /^(\d{2}) (\d{2})\/\d{2}$/.exec(card.displayCardNumber ?? '');
    const row = match && byLocalId.get(`${match[1]}${match[2]}`);
    if (!row) {
      problems.push(`numero "${card.displayCardNumber}"`);
      continue;
    }
    const agrees = row.nameEn ? nameKey(row.nameEn) === nameKey(card.name) : RARITY[row.rarity] ? RARITY[row.rarity] === card.rarity : row.rarity === '★★★' && !Object.values(RARITY).includes(card.rarity);
    if (!agrees) problems.push(`${row.localId} ${row.nameEn || row.rarity} ≠ ${card.name} ${card.rarity}`);
    const base = mastersetImageBase(card.imageUrl ?? '');
    if (base) pairs.push([row.localId, `M${base}`]);
  }
  if (problems.length) {
    console.warn(`${label}: abbinamento incerto, scartato (${problems.slice(0, 5).join('; ')})`);
    return null;
  }
  return pairs;
}

function collectImages(rows, html) {
  const byNumber = new Map();
  for (const [, src] of html.matchAll(/<a class="card [^"]*"[^>]*>\s*<img alt="[^"]*"[^>]*?src="([^"]+)"/g)) {
    const url = src.split('?')[0];
    const file = decodeURIComponent(url.slice(url.lastIndexOf('/') + 1));
    const match = /(?:^|-)(\d{3}):151_/.exec(file);
    if (match && url.startsWith(SQUARESPACE_IMAGES) && !byNumber.has(match[1])) {
      byNumber.set(match[1], `S${url.slice(SQUARESPACE_IMAGES.length)}`);
    }
  }
  return rows.filter((row) => byNumber.has(row.localId)).map((row) => [row.localId, byNumber.get(row.localId)]);
}

async function main() {
  const { ZH_CN_CATALOG_SETS } = loadDataFile('zh-cn-catalog.data');
  const output = {};
  let total = 0;
  const sources = [
    ...GEM_PACKS.map(({ setId, file }) => ({ setId, url: `${MASTERSET_DATA}${file}`, local: file, parse: gemPackImages })),
    ...COLLECT_151.map(({ setId, page }) => ({ setId, url: `${CARD_LISTS}${page}-card-list`, local: `${page}.html`, parse: collectImages })),
  ];
  for (const { setId, url, local, parse } of sources) {
    const rows = catalogRows(ZH_CN_CATALOG_SETS, setId);
    const pairs = parse(rows, await download(url, local), setId);
    if (!pairs) continue;
    const missing = new Set(rows.filter((row) => !row.image).map((row) => row.localId));
    const entries = pairs.filter(([localId]) => missing.has(localId));
    console.log(`${setId}: ${entries.length} immagini su ${missing.size} mancanti`);
    if (!entries.length) continue;
    output[setId] = entries.map(([localId, image]) => `${localId}:${image}`).join(' ');
    total += entries.length;
  }

  const lines = Object.entries(output).map(([setId, value]) => `  ${JSON.stringify(setId)}: ${JSON.stringify(value)},`);
  fs.writeFileSync(
    OUT,
    `// File generato da scripts/generate-pokecottage-images.js: non modificarlo a mano.
// Carte in cinese semplificato senza immagine nel catalogo: la scansione cinese di
// PokéCottage ("numero:immagine"; "M…" sotto ${MASTERSET_IMAGES}
// più "__thumb.webp"/"__large.webp", "S…" sotto ${SQUARESPACE_IMAGES}).
// Solo hotlink per uso personale: i termini del sito vietano copie e ridistribuzione.

export const POKECOTTAGE_IMAGES: Readonly<Record<string, string>> = {
${lines.join('\n')}
};
`,
  );
  console.log(`Scritte ${total} immagini in ${path.relative(process.cwd(), OUT)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
