/*
 * Genera src/catalog/ja-supplement.data.ts: le carte giapponesi che su TCGdex
 * mancano, prese dal sito ufficiale giapponese tramite il dataset aperto
 * github.com/type-null/PTCG-database (cartella data_jp, una carta per file).
 *
 *   node scripts/generate-ja-supplement.js
 *
 * Il repository viene clonato (solo data_jp) nella cartella temporanea, o letto
 * da TYPE_NULL_DIR se già presente.
 *
 * - Ogni cartella di type-null (codice del sito ufficiale, es. "XY1-Bx") si
 *   abbina all'espansione TCGdex con lo stesso nome giapponese o lo stesso
 *   codice; se TCGdex ha già carte in quell'espansione, almeno metà dei numeri
 *   devono avere lo stesso nome. Delle espansioni abbinate si aggiungono solo i
 *   numeri che TCGdex non ha (le espansioni vuote si riempiono del tutto).
 * - Le cartelle senza espansione TCGdex diventano espansioni nuove.
 * - Limitless TCG (limitlesstcg.com) dà data di uscita, nomi inglesi e
 *   immagini leggere, solo per le espansioni in cui almeno metà dei numeri ha lo
 *   stesso nome giapponese. Senza Limitless l'immagine è quella del sito ufficiale.
 * - Le carte senza numero di collezione (alcune promo) restano fuori.
 * - Le espansioni dell'era MEGA che sono solo su Limitless (appena uscite, non
 *   ancora su TCGdex né su type-null) si creano dal suo elenco: nomi giapponesi
 *   e inglesi, tipo, rarità e immagini.
 * - Le carte che ancora mancano a Limitless e al sito ufficiale (le rarità alte
 *   appena uscite) si prendono da Scrydex, solo per le espansioni in
 *   SCRYDEX_EXTRAS e solo per i numeri che nessun'altra fonte ha: appena
 *   Limitless le pubblica, vincono le sue.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const TCGdex = require('@tcgdex/sdk').default;

const OUT = path.join(__dirname, '..', 'src', 'catalog', 'ja-supplement.data.ts');
const REPO = 'https://github.com/type-null/PTCG-database.git';
const TN_DIR = process.env.TYPE_NULL_DIR || path.join(os.tmpdir(), 'binder-type-null');
const CACHE_DIR = path.join(os.tmpdir(), 'binder-limitless-pages');
const LIMITLESS = 'https://limitlesstcg.com/cards/jp';
const OFFICIAL_IMAGES = 'https://www.pokemon-card.com/assets/images/card_images/large/';
// Codici Limitless diversi da quelli delle espansioni (promo).
const LIMITLESS_ALIASES = { 'SV-P': 'SVP', 'M-P': 'MP', 'S-P': 'SP' };
// Quota minima di numeri con lo stesso nome per dire che due elenchi sono la stessa espansione.
const MIN_AGREEMENT = 0.5;
// Quota di carte dello stesso prodotto perché il suo nome valga per la cartella.
const SINGLE_PRODUCT = 0.8;

// Simbolo di rarità stampato sulla carta; i codici dal significato incerto restano vuoti.
const RARITY = {
  rare_c_c: 'C', rare_c: 'C', rare_c2: 'C',
  rare_u_c: 'U', rare_u: 'U', rare_u2: 'U',
  rare_r_c: 'R', rare_r: 'R',
  rare_rr: 'RR', rare_sr_c: 'SR', rare_ar: 'AR', rare_sar: 'SAR', rare_ur_c: 'UR',
  rare_hr: 'HR', rare_s_2: 'S', rare_ssr: 'SSR', rare_chr: 'CHR', rare_csr: 'CSR',
  rare_tr: 'TR', rare_ma: 'MA', rare_MUR: 'MUR', prismstar: 'プリズムスター', hikaru: 'ひかる',
};

const sameName = (value) => String(value ?? '').normalize('NFKC').replace(/\s+/g, '');
const numberKey = (value) => String(value).replace(/^0+(?=\d)/, '').toLowerCase();
const quoted = (value) => /「(.+?)」/.exec(value ?? '')?.[1] ?? null;

const GAME_PREFIX = /^ポケモンカードゲーム\s*(?:XY\s*BREAK|XY|BW|DPt|DP|LEGEND|サン[&＆]ムーン)?\s*/;
const PACK = /^(?:拡張パック|強化拡張パック|ハイクラスパック|コンセプトパック|強化パック)\s*「(.+)」$/;
function productName(product) {
  const rest = product.normalize('NFKC').replace(GAME_PREFIX, '').trim() || product;
  return PACK.exec(rest)?.[1] ?? /^「(.+)」$/.exec(rest)?.[1] ?? rest;
}

// ---------------------------------------------------------------- type-null

// Una copia interrotta (.git senza HEAD) non si aggiorna: si riparte da capo.
function isRepo(dir) {
  try {
    execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function ensureRepo() {
  if (fs.existsSync(path.join(TN_DIR, '.git')) && !isRepo(TN_DIR) && !process.env.TYPE_NULL_DIR) {
    fs.rmSync(TN_DIR, { recursive: true, force: true });
  }
  if (!fs.existsSync(path.join(TN_DIR, '.git'))) {
    execFileSync('git', ['clone', '--depth', '1', '--filter=blob:none', '--sparse', REPO, TN_DIR], {
      stdio: 'inherit',
    });
    execFileSync('git', ['-C', TN_DIR, 'sparse-checkout', 'set', 'data_jp'], { stdio: 'inherit' });
  } else if (!process.env.TYPE_NULL_DIR) {
    execFileSync('git', ['-C', TN_DIR, 'pull', '--depth', '1'], { stdio: 'inherit' });
  }
}

// Cartelle di type-null con le carte numerate, una per numero.
function readTypeNull() {
  const root = path.join(TN_DIR, 'data_jp');
  const groups = [];
  for (const dir of fs.readdirSync(root).sort()) {
    if (dir === 'no_set') continue;
    const raw = fs
      .readdirSync(path.join(root, dir))
      .map((file) => JSON.parse(fs.readFileSync(path.join(root, dir, file), 'utf8')))
      .sort((a, b) => a.jp_id - b.jp_id);
    // Prodotto di ogni carta (la prima fonte): se quasi tutte vengono dallo
    // stesso, il suo nome è quello dell'espansione.
    const products = new Map();
    for (const card of raw) {
      const source = card.sources?.[0]?.name;
      if (source) products.set(source, (products.get(source) ?? 0) + 1);
    }
    const [product = '', count = 0] = [...products].sort((a, b) => b[1] - a[1])[0] ?? [];
    const single = raw.length > 0 && count / raw.length >= SINGLE_PRODUCT;
    const cards = new Map();
    for (const card of raw) {
      // Senza numero, o con il codice dell'espansione al posto del numero: niente id stabile.
      if (!card.number || !/\d/.test(card.number)) continue;
      // Solo lettere e cifre: "DPBP#269" → "DPBP269", "127XY-P" → "127", "－ / 093" → "093".
      const localId = card.number
        .normalize('NFKC')
        .replace(/[A-Z]+-P$/, '')
        .replace(/[^A-Za-z0-9]/g, '');
      if (!localId) continue;
      if (cards.has(localId)) continue;
      cards.set(localId, {
        localId,
        name: card.name,
        image: card.img?.startsWith(OFFICIAL_IMAGES) ? card.img.slice(OFFICIAL_IMAGES.length) : '',
        rarity: RARITY[card.rarity] ?? '',
        hp: card.hp ?? null,
        types: card.types_en ?? card.types ?? [],
      });
    }
    if (cards.size > 0) groups.push({ dir, product, single, cards: [...cards.values()] });
  }
  return groups;
}

// ---------------------------------------------------------------- Limitless

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(text) {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match)
    .replace(/\s+/g, ' ')
    .trim();
}

fs.mkdirSync(CACHE_DIR, { recursive: true });
async function page(url) {
  const file = path.join(CACHE_DIR, `${url.replace(/[^a-z0-9]+/gi, '_')}.html`);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': 'binder-app catalog importer' } });
      if (response.status === 404) return '';
      if (response.ok) {
        const html = await response.text();
        fs.writeFileSync(file, html);
        return html;
      }
    } catch {
      // rete instabile: si riprova
    }
    await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
  }
  throw new Error(`Limitless non risponde: ${url}`);
}

// ---------------------------------------------------------------- Scrydex

// Uso personale, scelto dall'utente: i termini di Scrydex vietano di copiarne
// i dati. Le immagini restano su Scrydex (riferimento "X:<id>") e non passano
// ai connettori MCP. Da togliere se l'app diventa pubblica o commerciale.
const SCRYDEX = 'https://scrydex.com/pokemon';
const SCRYDEX_EXTRAS = { M7: 'aura-seeker/m7_ja' };
const SCRYDEX_CACHE = path.join(os.tmpdir(), 'binder-scrydex-cards');
const SCRYDEX_TYPES = {
  草: 'Grass', 炎: 'Fire', 水: 'Water', 雷: 'Lightning', 超: 'Psychic', 闘: 'Fighting',
  悪: 'Darkness', 鋼: 'Metal', フェアリー: 'Fairy', ドラゴン: 'Dragon', 竜: 'Dragon', 無: 'Colorless',
};
const SCRYDEX_RARITY = {
  コモン: 'C', アンコモン: 'U', レア: 'R', ダブルレア: 'RR', アートレア: 'AR', スーパーレア: 'SR',
  スペシャルアートレア: 'SAR', ウルトラレア: 'UR', 超ウルトラレア: 'MUR', ハイパーレア: 'HR',
};

// Una richiesta al secondo, con le pagine in cache nella cartella temporanea.
let lastScrydex = 0;
async function scrydexPage(url, name) {
  fs.mkdirSync(SCRYDEX_CACHE, { recursive: true });
  const file = path.join(SCRYDEX_CACHE, `${name}.html`);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  const wait = lastScrydex + 1000 - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastScrydex = Date.now();
  const response = await fetch(url, { headers: { 'User-Agent': 'binder-app catalog importer' } });
  if (!response.ok) throw new Error(`Scrydex ${response.status}: ${url}`);
  const html = await response.text();
  fs.writeFileSync(file, html);
  return html;
}

const VALUE_TYPES = new Set(['string', 'string[]', 'integer', 'number', 'boolean', 'array', 'object', 'object[]']);
// Campi della scheda "Data Details" (campo, tipo, descrizione, valore).
function scrydexFields(html) {
  const tokens = html
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, '\n')
    .split('\n')
    .map((token) => decode(token))
    .filter(Boolean);
  const start = tokens.indexOf('Data Details');
  const fields = {};
  for (let i = start + 1; start >= 0 && i < tokens.length - 1; i++) {
    if (!VALUE_TYPES.has(tokens[i + 1]) || tokens[i] in fields) continue;
    const [key, type] = [tokens[i], tokens[i + 1]];
    let j = i + 2;
    if (/^(The|Any) /.test(tokens[j] ?? '')) j++;
    if (type.endsWith('[]') || type === 'array') {
      if (tokens[j] !== '[') continue;
      const end = tokens.indexOf(']', j);
      fields[key] = tokens.slice(j + 1, end).join(', ').split(/,\s*/).filter(Boolean);
    } else if (type !== 'object') {
      fields[key] = tokens[j];
    }
  }
  const title = /<title>([^<]*)/.exec(html)?.[1] ?? '';
  fields.nameEn = decode(title).replace(/\s+#\S+\s+-.*$/, '');
  return fields;
}

// Carte dell'espansione su Scrydex che mancano a `known` (numeri normalizzati).
async function scrydexCards(path_, known) {
  const html = await scrydexPage(`${SCRYDEX}/expansions/${path_}`, path_.replace(/\W+/g, '_'));
  const id = path_.split('/').pop();
  const links = new Map();
  for (const [, slug, number] of html.matchAll(new RegExp(`href="/pokemon/cards/([^/"]+)/${id}-(\\w+)`, 'g'))) {
    if (!links.has(number)) links.set(number, slug);
  }
  const cards = [];
  for (const [number, slug] of links) {
    if (known.has(numberKey(number))) continue;
    const fields = scrydexFields(await scrydexPage(`${SCRYDEX}/cards/${slug}/${id}-${number}`, `${id}-${number}`));
    if (!fields.name) continue;
    const pokemon = fields.supertype === 'ポケモン';
    cards.push({
      localId: /^\d+$/.test(number) ? number.padStart(3, '0') : number,
      name: fields.name,
      ...(fields.nameEn && fields.nameEn !== fields.name && { nameEn: fields.nameEn }),
      image: `X:${id}-${number}`,
      // "114/078 MUR": il codice stampato sulla carta; se manca, dal nome della rarità.
      rarity: /\s([A-Z]+)$/.exec(fields.printed_number ?? '')?.[1] ?? SCRYDEX_RARITY[fields.rarity] ?? '',
      hp: pokemon && /^\d+$/.test(fields.hp ?? '') ? Number(fields.hp) : null,
      types: pokemon ? (fields.types ?? []).map((type) => SCRYDEX_TYPES[type]).filter(Boolean) : [],
    });
  }
  return cards;
}

// Simboli di tipo e rarità degli elenchi di Limitless.
const LIMITLESS_TYPES = {
  G: 'Grass', R: 'Fire', W: 'Water', L: 'Lightning', P: 'Psychic', F: 'Fighting',
  D: 'Darkness', M: 'Metal', Y: 'Fairy', N: 'Dragon', C: 'Colorless',
};
const LIMITLESS_RARITY = {
  Common: 'C', Uncommon: 'U', Rare: 'R', 'Double Rare': 'RR', 'Art Rare': 'AR', 'Super Rare': 'SR',
  'Special Art Rare': 'SAR', 'Ultra Rare': 'UR', 'Hyper Rare': 'HR', 'Mega Ultra Rare': 'MUR',
  'Shiny Rare': 'S', 'Shiny Super Rare': 'SSR', 'ACE SPEC Rare': 'ACE',
};

// Elenco completo di un'espansione: numero, nome, tipo (solo Pokémon) e rarità.
async function limitlessList(code) {
  const html = await page(`${LIMITLESS}/${code}?display=list`);
  const text = (cell) => decode((cell ?? '').replace(/<[^>]+>/g, ' '));
  const cards = [];
  for (const [, body] of html.matchAll(/<tr data-hover="[^"]*">([\s\S]*?)<\/tr>/g)) {
    const cells = [...body.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((match) => match[1]);
    const link = /href="\/cards\/jp\/([^/"]+)\/([^"?]+)"/.exec(cells[1] ?? '');
    if (!link || link[1] !== code) continue;
    const symbol = /<span class="ptcg-symbol">([A-Z])<\/span>/.exec(cells[3] ?? '')?.[1];
    cards.push({
      number: link[2],
      name: text(cells[2]),
      type: (symbol && LIMITLESS_TYPES[symbol]) || null,
      rarity: LIMITLESS_RARITY[text(cells[4])] ?? '',
    });
  }
  return cards;
}

const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
// Codice → { nome inglese, data di uscita } dall'elenco delle espansioni.
async function limitlessSets() {
  const html = await page(LIMITLESS);
  const sets = new Map();
  const row =
    /<a href="\/cards\/jp\/([^"?]+)"><img class="set"[^>]*>\s*([^<]+?)\s*<span[^>]*>[^<]*<\/span><\/a><\/td>\s*<td><a href="[^"]*">(\d{1,2}) (\w{3}) (\d{2})<\/a>/g;
  for (let match; (match = row.exec(html)); ) {
    const [, code, name, day, month, year] = match;
    const century = Number(year) > 90 ? '19' : '20';
    const date = `${century}${year}-${String(MONTHS[month]).padStart(2, '0')}-${day.padStart(2, '0')}`;
    sets.set(code, { name: decode(name), date });
  }
  // Righe senza data: almeno il nome.
  const plain = /<a href="\/cards\/jp\/([^"?]+)"><img class="set"[^>]*>\s*([^<]+?)\s*</g;
  for (let match; (match = plain.exec(html)); ) {
    if (!sets.has(match[1])) sets.set(match[1], { name: decode(match[2]), date: '' });
  }
  return sets;
}

// Numero → nome, e il nome giapponese dell'espansione secondo Limitless.
async function limitlessCards(code, english) {
  const html = await page(`${LIMITLESS}/${code}?display=list${english ? '&translate=en' : ''}`);
  const cards = new Map();
  const row =
    /<td><a href="\/cards\/jp\/([^/"]+)\/([^"?]+)[^"]*">[^<]*<\/a><\/td>\s*<td><a href="[^"]*">([^<]*)<\/a><\/td>/g;
  for (let match; (match = row.exec(html)); ) {
    if (match[1] === code && !cards.has(numberKey(match[2]))) {
      cards.set(numberKey(match[2]), { number: match[2], name: decode(match[3]) });
    }
  }
  const tooltip = /<span class="card-set" data-tooltip="([^"]*)"><img class="set" alt="([^"]*)"/.exec(html);
  return { cards, setName: tooltip && tooltip[2] === code ? decode(tooltip[1]) : null };
}

function agreement(ours, theirs) {
  if (ours.length === 0 || theirs.size === 0) return 0;
  let same = 0;
  for (const card of ours) {
    if (sameName(theirs.get(numberKey(card.localId))?.name) === sameName(card.name)) same++;
  }
  return same / Math.min(ours.length, theirs.size);
}

// ---------------------------------------------------------------- TCGdex

async function mapLimit(items, limit, fn) {
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const index = next++;
        await fn(items[index], index);
      }
    }),
  );
}

async function tcgdexSets() {
  const sdk = new TCGdex('ja');
  const resumes = await sdk.set.list();
  const sets = [];
  await mapLimit(resumes, 4, async (resume) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const set = await sdk.set.get(resume.id);
        if (set) {
          sets.push({
            id: set.id,
            name: set.name,
            serie: { id: set.serie?.id ?? '', name: set.serie?.name ?? '' },
            cards: (set.cards ?? []).map((card) => ({ localId: card.localId, name: card.name })),
          });
        }
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1)));
      }
    }
    throw new Error(`TCGdex non risponde per ${resume.id}`);
  });
  return sets;
}

// ---------------------------------------------------------------- serie

// Inizio di ogni era giapponese (data di uscita della prima espansione).
const ERA_STARTS = [
  ['M', '2025-08-01'],
  ['SV', '2023-01-20'],
  ['S', '2019-12-06'],
  ['SM', '2016-12-09'],
  ['XYb', '2015-09-26'],
  ['XY', '2013-12-06'],
  ['BW', '2010-12-03'],
  ['L', '2009-12-04'],
  ['DPt', '2008-07-01'],
  ['DP', '2006-09-01'],
];

// Era dal nome del prodotto, poi dalla data di uscita, poi dal codice: serve
// a raggruppare le espansioni nuove con le serie TCGdex esistenti.
function eraOf(group, releaseDate) {
  const product = group.product.normalize('NFKC');
  const eras = [
    [/ポケモンカードゲーム\s*DPt/, 'DPt'],
    [/ポケモンカードゲーム\s*DP/, 'DP'],
    [/ポケモンカードゲーム\s*LEGEND/, 'L'],
    [/ポケモンカードゲーム\s*BW/, 'BW'],
    [/ポケモンカードゲーム\s*XY\s*BREAK/, 'XYb'],
    [/ポケモンカードゲーム\s*XY/, 'XY'],
    [/ポケモンカードゲーム\s*サン[&＆]ムーン/, 'SM'],
  ];
  for (const [pattern, era] of eras) if (pattern.test(product)) return era;
  if (releaseDate) return ERA_STARTS.find(([, start]) => releaseDate >= start)?.[0] ?? null;
  if (/^SV/.test(group.dir)) return 'SV';
  if (/^SM/.test(group.dir)) return 'SM';
  if (/^(DPt|DP)/.test(group.dir)) return group.dir.startsWith('DPt') ? 'DPt' : 'DP';
  if (/^S/.test(group.dir)) return 'S';
  if (/^XY/.test(group.dir)) return 'XY';
  if (/^BW/.test(group.dir)) return 'BW';
  return null;
}
// Ere che TCGdex non ha: si usa il nome della linea di prodotti.
const EXTRA_SERIES = {
  DP: { id: 'DP', name: 'DP' },
  DPt: { id: 'DPt', name: 'DPt' },
  other: { id: 'other', name: 'その他' },
};

// ---------------------------------------------------------------- main

async function main() {
  ensureRepo();
  const [groups, tcgdex, limitless] = await Promise.all([
    Promise.resolve(readTypeNull()),
    tcgdexSets(),
    limitlessSets(),
  ]);
  console.log(`type-null: ${groups.length} cartelle, TCGdex: ${tcgdex.length} espansioni, Limitless: ${limitless.size}`);

  const series = new Map();
  for (const set of tcgdex) if (set.serie.id && !series.has(set.serie.id)) series.set(set.serie.id, set.serie);
  const tcgdexIds = new Set(tcgdex.map((set) => set.id.toLowerCase()));

  // Cartella → espansione TCGdex.
  const targets = new Map(); // id dell'espansione → { tcgdex, groups }
  const unmatched = [];
  for (const group of groups) {
    const name = quoted(group.product) ?? group.product;
    let best = null;
    for (const set of tcgdex) {
      const byName = group.single && sameName(set.name) === sameName(name);
      const byCode =
        set.id.toLowerCase() === group.dir.toLowerCase() ||
        set.id.toLowerCase() === group.dir.replace(/-B$/, '').toLowerCase();
      if (!byName && !byCode) continue;
      const score = set.cards.length
        ? agreement(group.cards, new Map(set.cards.map((card) => [numberKey(card.localId), card])))
        : null;
      // Con carte su TCGdex decidono i nomi; senza, basta lo stesso nome o lo stesso codice.
      if (score !== null && score < MIN_AGREEMENT) continue;
      // A parità (TCGdex a volte dà lo stesso nome a due espansioni vuote)
      // vince quella con il codice che inizia come la cartella: "XY11-Br" → "XY11b".
      const sameSeries = set.id.toLowerCase().startsWith(group.dir.split('-')[0].toLowerCase());
      const rank = (score ?? 0) + (byName ? 0.5 : 0) + (byCode ? 0.25 : 0) + (sameSeries ? 0.1 : 0);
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

  const output = [];
  let added = 0;

  // Espansioni TCGdex: solo i numeri che mancano.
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
    output.push({ id, extendsTcgdex: true, name: target.tcgdex.name, serie: target.tcgdex.serie, cards, all: [...target.tcgdex.cards, ...cards] });
    added += cards.length;
  }

  // Espansioni nuove.
  for (const group of unmatched) {
    let id = group.dir;
    if (tcgdexIds.has(id.toLowerCase())) id = `${id}-tn`;
    // Espansioni ("拡張パック「…」"): il nome tra virgolette; deck, box e set:
    // il nome del prodotto, senza il prefisso del gioco. Se il nome è già di
    // un'espansione TCGdex, il prodotto intero.
    const short = group.single ? productName(group.product) : id;
    const taken = tcgdex.some((set) => sameName(set.name) === sameName(short));
    const name = taken ? group.product : short;
    output.push({ id, extendsTcgdex: false, name, cards: group.cards, all: group.cards, dir: group.dir, group });
    added += group.cards.length;
  }

  // Limitless: data, nomi inglesi e immagini, solo se l'elenco torna.
  const lowerCodes = new Map([...limitless.keys()].map((code) => [code.toLowerCase(), code]));
  await mapLimit(output, 3, async (entry) => {
    const candidates = [LIMITLESS_ALIASES[entry.id], entry.id, entry.dir, entry.dir && LIMITLESS_ALIASES[entry.dir]]
      .filter(Boolean)
      .map((code) => lowerCodes.get(code.toLowerCase()))
      .filter(Boolean);
    for (const code of [...new Set(candidates)]) {
      const japanese = await limitlessCards(code, false);
      if (agreement(entry.all, japanese.cards) < MIN_AGREEMENT) continue;
      const english = await limitlessCards(code, true);
      entry.limitless = code;
      entry.releaseDate = limitless.get(code)?.date ?? '';
      if (!entry.extendsTcgdex) {
        entry.nameEn = limitless.get(code)?.name;
        const official = quoted(japanese.setName) ?? japanese.setName;
        if (official && entry.name === entry.id) entry.name = official;
      }
      for (const card of entry.cards) {
        const key = numberKey(card.localId);
        const theirs = japanese.cards.get(key);
        if (!theirs || sameName(theirs.name) !== sameName(card.name)) continue;
        card.limitlessNumber = theirs.number;
        const translated = english.cards.get(key)?.name;
        if (translated && translated !== theirs.name) card.nameEn = translated;
      }
      return;
    }
  });

  // Espansioni dell'era MEGA solo su Limitless: nessun'altra fonte le ha ancora.
  const covered = new Set(
    [...output.flatMap((entry) => [entry.limitless, entry.id, entry.dir]), ...groups.map((group) => group.dir)]
      .filter(Boolean)
      .map((code) => code.toLowerCase()),
  );
  for (const [id, alias] of Object.entries(LIMITLESS_ALIASES)) {
    if (tcgdexIds.has(id.toLowerCase()) || covered.has(id.toLowerCase())) covered.add(alias.toLowerCase());
  }
  const megaStart = ERA_STARTS.find(([era]) => era === 'M')[1];
  for (const [code, info] of limitless) {
    if (!info.date || info.date < megaStart) continue;
    if (tcgdexIds.has(code.toLowerCase()) || covered.has(code.toLowerCase())) continue;
    const list = await limitlessList(code);
    if (list.length === 0) continue;
    const [japanese, english] = await Promise.all([limitlessCards(code, false), limitlessCards(code, true)]);
    const cards = list.map((card) => {
      const translated = english.cards.get(numberKey(card.number))?.name;
      return {
        // Numeri a tre cifre come su TCGdex ("M6-001"): gli id restano gli stessi quando arriva.
        localId: /^\d+$/.test(card.number) ? card.number.padStart(3, '0') : card.number,
        name: card.name,
        ...(translated && translated !== card.name && { nameEn: translated }),
        image: '',
        limitlessNumber: card.number,
        rarity: card.rarity,
        hp: null,
        types: card.type ? [card.type] : [],
      };
    });
    output.push({
      id: code,
      extendsTcgdex: false,
      name: quoted(japanese.setName) ?? japanese.setName ?? code,
      nameEn: info.name,
      releaseDate: info.date,
      limitless: code,
      // Il numero stampato "/078": le rarità segrete aggiunte dopo lo superano.
      official: cards.length,
      cards,
      all: cards,
      group: { dir: code, product: '' },
    });
    added += cards.length;
    console.log(`Solo su Limitless: ${code} (${info.name}), ${cards.length} carte`);
  }

  // Scrydex: solo i numeri che le altre fonti non hanno ancora.
  for (const entry of output) {
    const scrydex = SCRYDEX_EXTRAS[entry.id];
    if (!scrydex) continue;
    const known = new Set(entry.all.map((card) => numberKey(card.localId)));
    const extra = await scrydexCards(scrydex, known);
    entry.cards.push(...extra);
    added += extra.length;
    console.log(`Scrydex: ${entry.id}, ${extra.length} carte in più`);
  }

  for (const entry of output) {
    if (entry.extendsTcgdex) continue;
    const era = eraOf(entry.group, entry.releaseDate);
    entry.serie = (era && (series.get(era) ?? EXTRA_SERIES[era])) || EXTRA_SERIES.other;
  }

  output.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  const withLimitless = output.filter((entry) => entry.limitless).length;
  console.log(
    `Espansioni TCGdex completate: ${output.filter((e) => e.extendsTcgdex).length}, ` +
      `nuove: ${output.filter((e) => !e.extendsTcgdex).length}, carte aggiunte: ${added}, ` +
      `con Limitless: ${withLimitless}`,
  );

  // Una riga per carta: numero, nome, nome inglese, immagine, rarità, PS, tipi.
  // Immagine: "L<numero>" = scansione Limitless, altrimenti percorso sul sito ufficiale.
  const clean = (value) => String(value ?? '').replace(/[\t\n`$\\]/g, ' ');
  const rows = (entry) =>
    entry.cards
      .map((card) =>
        [
          card.localId,
          card.name,
          card.nameEn ?? '',
          entry.limitless && card.limitlessNumber ? `L${card.limitlessNumber}` : card.image,
          card.rarity,
          card.hp ?? '',
          card.types.join(','),
        ]
          .map(clean)
          .join('\t'),
      )
      .join('\n');
  const sets = output.map((entry) => ({
    id: entry.id,
    extendsTcgdex: entry.extendsTcgdex,
    name: entry.name,
    ...(entry.nameEn && { nameEn: entry.nameEn }),
    releaseDate: entry.releaseDate ?? '',
    ...(entry.official && entry.official < entry.cards.length && { official: entry.official }),
    serie: entry.serie,
    limitless: entry.limitless ?? null,
    cards: rows(entry),
  }));
  const body = sets
    .map((set) => {
      const { cards, ...meta } = set;
      return `  {\n    ${JSON.stringify(meta).slice(1, -1)},\n    cards: \`${cards}\`,\n  },`;
    })
    .join('\n');
  fs.writeFileSync(
    OUT,
    [
      '// File generato da scripts/generate-ja-supplement.js: non modificarlo a mano.',
      '// Carte giapponesi che mancano su TCGdex, dal sito ufficiale tramite',
      '// github.com/type-null/PTCG-database; date, nomi inglesi e immagini da Limitless TCG;',
      '// le carte non ancora pubblicate altrove da Scrydex (immagini "X:<id>").',
      '',
      "import type { SupplementSetRow } from './supplement-row';",
      '',
      `export const JA_SUPPLEMENT_SETS: readonly SupplementSetRow[] = [`,
      body,
      '];',
      '',
    ].join('\n'),
  );
  console.log(`→ ${path.relative(process.cwd(), OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
