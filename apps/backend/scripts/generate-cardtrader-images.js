/*
 * Scarica da CardTrader le immagini delle carte che nell'app non ne hanno
 * nessuna (né TCGdex, né le altre alternative di card-images.ts) e genera
 * src/catalog/cardtrader-images.data.ts.
 *
 *   node scripts/generate-cardtrader-images.js
 *
 * Serve CARDTRADER_TOKEN in .env. Le immagini finiscono, in WebP, nel frontend:
 * apps/frontend/public/card-images/<lingua>/<espansione>/<numero>/{low,high}.webp
 * (245 e 600 px di larghezza, come TCGdex). Le converte sharp, dalle dipendenze
 * del frontend.
 *
 * Abbinamento carta ↔ blueprint di CardTrader (solo carte singole):
 * - giapponesi: espansione con lo stesso codice (SV2a ↔ sv2a) e stesso numero.
 *   L'espansione vale solo se almeno l'80% delle carte del catalogo ha un
 *   numero anche su CardTrader e, dove l'app conosce il nome inglese, i nomi
 *   tornano: così si scartano i codici uguali di espansioni diverse (SVI è il
 *   set base inglese). Se il nome inglese della carta è noto, deve tornare.
 * - inglesi: espansione dal nome (vedi candidateExpansions), stesso numero e
 *   stesso nome.
 * Un'immagine vale se è davvero una carta (almeno 300 px, proporzioni di carta).
 *
 * Risposte di CardTrader e originali restano in una cache nella cartella
 * temporanea, così una seconda esecuzione è veloce. Uso personale: CardTrader
 * non dà licenze sulle immagini.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

require('ts-node').register({ transpileOnly: true });
const { fallbackCardImage } = require('../src/catalog/card-images');
const { supplementSets } = require('../src/catalog/catalog-supplement');
const { englishCardName } = require('../src/catalog/english-names');
const {
  candidateExpansions,
  normalizeSetName,
} = require('../src/pricing/cardtrader');
const sharp = require(
  path.join(__dirname, '..', '..', 'frontend', 'node_modules', 'sharp'),
);

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'src', 'catalog', 'cardtrader-images.data.ts');
const PUBLIC_DIR = path.join(ROOT, '..', 'frontend', 'public', 'card-images');
const CACHE = path.join(os.tmpdir(), 'binder-cardtrader-cache');
const API = 'https://api.cardtrader.com/api/v2';
const SITE = 'https://www.cardtrader.com';
const POKEMON = 5;
const SINGLES = 73;
const SIZES = { low: 245, high: 600 };

function token() {
  const env = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
  const line = env
    .split(/\r?\n/)
    .find((row) => row.startsWith('CARDTRADER_TOKEN='));
  const value = line
    ?.slice('CARDTRADER_TOKEN='.length)
    .trim()
    .replace(/^["']|["']$/g, '');
  if (!value) throw new Error('CARDTRADER_TOKEN mancante in .env');
  return value;
}

// Una richiesta alla volta, ben sotto i limiti di CardTrader.
let lastCall = 0;
async function api(route, auth) {
  const file = path.join(
    CACHE,
    'api',
    `${route.replace(/[^a-z0-9]+/gi, '_')}.json`,
  );
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const wait = lastCall + 150 - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastCall = Date.now();
  const res = await fetch(`${API}${route}`, {
    headers: { Authorization: `Bearer ${auth}` },
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`CardTrader ${route}: ${res.status}`);
  const body = await res.json();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(body));
  return body;
}

async function tcgdex(route) {
  const res = await fetch(`https://api.tcgdex.net/v2${route}`, {
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`TCGdex ${route}: ${res.status}`);
  return res.json();
}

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

// "001/150" → "1", "SWSH001" → "SWSH1", "TG05" → "TG5".
const number = (value) =>
  String(value ?? '')
    .toUpperCase()
    .split('/')[0]
    .trim()
    .replace(/^([A-Z]*)0+(\d)/, '$1$2');

// "Miraidon ex" ↔ "Miraidon ex", "Shaymin ◇ Prism Star" ↔ "Shaymin ◇".
function sameName(cardtrader, english) {
  const a = normalizeSetName(cardtrader);
  const b = normalizeSetName(english);
  return (
    Boolean(a && b) &&
    (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `))
  );
}

// Le alternative già note non contano: le immagini già scaricate da qui sì.
const hasImage = (appId) => {
  const url = fallbackCardImage(appId, 'low');
  return Boolean(url) && !url.startsWith('/card-images/');
};
const setOf = (card) =>
  card.id.slice(0, card.id.length - card.localId.length - 1);

// Blueprint con quel numero: prima quelli col nome giusto, poi i non reverse.
function pick(blueprints, localId, englishName) {
  const found = blueprints.filter(
    (bp) =>
      number(bp.fixed_properties?.collector_number) === number(localId) &&
      bp.image?.url,
  );
  const named = englishName
    ? found.filter((bp) => sameName(bp.name, englishName))
    : found;
  return named.sort(
    (a, b) =>
      /reverse/i.test(a.version ?? '') - /reverse/i.test(b.version ?? ''),
  )[0];
}

async function japanese(expansions, auth) {
  const list = await tcgdex('/ja/cards');
  const cards = list.map((card) => ({
    id: card.id,
    setId: setOf(card),
    localId: card.localId,
    english: englishCardName(card.name, 'ja'),
    missing: !card.image && !hasImage(`ja:${card.id}`),
  }));
  const known = new Set(cards.map((card) => card.id));
  for (const set of supplementSets('ja')) {
    for (const card of set.cards) {
      if (known.has(card.id)) continue;
      cards.push({
        id: card.id,
        setId: set.id,
        localId: card.localId,
        english: card.nameEn ?? englishCardName(card.name, 'ja'),
        missing: !card.image.low || card.image.low.startsWith('/card-images/'),
      });
    }
  }

  const byCode = new Map(
    expansions.map((exp) => [exp.code.toLowerCase(), exp]),
  );
  const bySet = new Map();
  for (const card of cards)
    (bySet.get(card.setId) ?? bySet.set(card.setId, []).get(card.setId)).push(
      card,
    );

  const found = [];
  const rejected = [];
  for (const [setId, setCards] of bySet) {
    if (!setCards.some((card) => card.missing)) continue;
    const exp = byCode.get(setId.toLowerCase());
    if (!exp) continue;
    const blueprints = (
      await api(`/blueprints/export?expansion_id=${exp.id}`, auth)
    ).filter((bp) => bp.category_id === SINGLES);
    const numbers = new Set(
      blueprints.map((bp) => number(bp.fixed_properties?.collector_number)),
    );
    const agree =
      setCards.filter((card) => numbers.has(number(card.localId))).length /
      setCards.length;
    const named = setCards.filter(
      (card) => card.english && numbers.has(number(card.localId)),
    );
    const nameAgree = named.length
      ? named.filter((card) => pick(blueprints, card.localId, card.english))
          .length / named.length
      : 1;
    if (agree < 0.8 || (named.length >= 5 && nameAgree < 0.7)) {
      rejected.push(
        `${setId} (${Math.round(agree * 100)}% numeri, ${Math.round(nameAgree * 100)}% nomi)`,
      );
      continue;
    }
    for (const card of setCards) {
      if (!card.missing) continue;
      const bp = pick(blueprints, card.localId, card.english);
      if (bp) found.push({ lang: 'ja', setId, localId: card.localId, bp });
    }
  }
  console.log(
    `Giapponesi senza immagine: ${cards.filter((card) => card.missing).length}`,
  );
  if (rejected.length)
    console.log(`  espansioni scartate: ${rejected.join(', ')}`);
  return found;
}

async function english(expansions, auth) {
  const [list, sets] = await Promise.all([
    tcgdex('/en/cards'),
    tcgdex('/en/sets'),
  ]);
  const setNames = new Map(sets.map((set) => [set.id, set.name]));
  const missing = list.filter((card) => !card.image && !hasImage(card.id));
  const bySet = new Map();
  for (const card of missing)
    (
      bySet.get(setOf(card)) ?? bySet.set(setOf(card), []).get(setOf(card))
    ).push(card);

  const found = [];
  for (const [setId, setCards] of bySet) {
    const name = setNames.get(setId);
    if (!name) continue;
    const blueprints = [];
    for (const exp of candidateExpansions(name, expansions)) {
      const rows = await api(`/blueprints/export?expansion_id=${exp.id}`, auth);
      blueprints.push(...rows.filter((bp) => bp.category_id === SINGLES));
    }
    for (const card of setCards) {
      const bp = pick(blueprints, card.localId, card.name);
      if (bp) found.push({ lang: 'en', setId, localId: card.localId, bp });
    }
  }
  console.log(`Inglesi senza immagine: ${missing.length}`);
  return found;
}

// Originale (655×914) in cache, poi le due misure WebP.
async function download(entry) {
  const original = path.join(
    CACHE,
    'images',
    `${entry.bp.id}${path.extname(entry.bp.image.url) || '.jpg'}`,
  );
  if (!fs.existsSync(original)) {
    let body = null;
    for (let attempt = 0; attempt < 3 && !body; attempt++) {
      try {
        const res = await fetch(`${SITE}${entry.bp.image.url}`, {
          signal: AbortSignal.timeout(60_000),
        });
        if (res.status === 200) body = Buffer.from(await res.arrayBuffer());
        else if (res.status === 404) return false;
      } catch {
        // rete instabile: si riprova
      }
    }
    if (!body) return false;
    fs.mkdirSync(path.dirname(original), { recursive: true });
    fs.writeFileSync(original, body);
  }
  const meta = await sharp(original)
    .metadata()
    .catch(() => null);
  if (!meta?.width || !meta.height || meta.height < 300) return false;
  const ratio = meta.width / meta.height;
  if (ratio < 0.66 || ratio > 0.77) return false;

  const dir = path.join(PUBLIC_DIR, entry.lang, entry.setId, entry.localId);
  fs.mkdirSync(dir, { recursive: true });
  for (const [size, width] of Object.entries(SIZES)) {
    await sharp(original)
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 72, effort: 6 })
      .toFile(path.join(dir, `${size}.webp`));
  }
  return true;
}

// { "ja:SV2a": "001 002 …" } con i numeri in ordine.
function grouped(entries) {
  const bySet = {};
  for (const { lang, setId, localId } of entries)
    (bySet[`${lang}:${setId}`] ??= []).push(localId);
  const keys = Object.keys(bySet).sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true }),
  );
  return Object.fromEntries(
    keys.map((key) => [
      key,
      bySet[key]
        .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
        .join(' '),
    ]),
  );
}

async function main() {
  const auth = token();
  const expansions = (await api('/expansions', auth)).filter(
    (exp) => exp.game_id === POKEMON,
  );
  const candidates = [
    ...(await japanese(expansions, auth)),
    ...(await english(expansions, auth)),
  ];

  // Elenco degli abbinamenti, per controllarli a mano.
  fs.writeFileSync(
    path.join(CACHE, 'matches.json'),
    JSON.stringify(
      candidates.map(({ lang, setId, localId, bp }) => ({
        lang,
        setId,
        localId,
        blueprint: bp.id,
        name: bp.name,
        expansion: bp.expansion_id,
      })),
      null,
      1,
    ),
  );
  fs.rmSync(PUBLIC_DIR, { recursive: true, force: true });
  const saved = [];
  let done = 0;
  await mapLimit(candidates, 4, async (entry) => {
    if (await download(entry)) saved.push(entry);
    if (++done % 50 === 0)
      console.log(`  immagini: ${done}/${candidates.length}`);
  });
  for (const lang of ['ja', 'en']) {
    const count = saved.filter((entry) => entry.lang === lang).length;
    const tried = candidates.filter((entry) => entry.lang === lang).length;
    console.log(
      `${lang}: ${count} immagini scaricate (${tried} carte abbinate)`,
    );
  }

  fs.writeFileSync(
    OUT,
    [
      '// File generato da scripts/generate-cardtrader-images.js: non modificarlo a mano.',
      '// Per espansione ("ja:SV2a"), i numeri delle carte con un\'immagine scaricata da CardTrader.',
      '',
      `export const CARDTRADER_IMAGES: Readonly<Record<string, string>> = ${JSON.stringify(grouped(saved), null, 2)};`,
      '',
    ].join('\n'),
  );
  console.log(`→ ${path.relative(process.cwd(), OUT)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
