/*
 * Genera src/catalog/english-names.data.ts: nomi inglesi delle espansioni e
 * delle carte giapponesi e cinesi, da mostrare accanto ai nomi originali.
 *
 *   node scripts/generate-english-names.js
 *
 * - Espansioni giapponesi: il nome inglese che Limitless TCG (limitlesstcg.com)
 *   dà a ogni espansione, per codice.
 * - Carte giapponesi: per ogni espansione, l'elenco di Limitless in giapponese
 *   e quello tradotto in inglese. Una coppia vale solo se il nome giapponese di
 *   Limitless coincide con quello di TCGdex per lo stesso numero. Il dizionario
 *   è per nome (lo stesso nome giapponese ha lo stesso nome inglese), così vale
 *   anche per le carte delle espansioni che Limitless non ha.
 * - Carte cinesi: la gemella giapponese con lo stesso id TCGdex. Le espansioni
 *   cinesi in cui le gemelle non tornano (dati TCGdex sbagliati o numerazioni
 *   diverse) si scartano. Espansione cinese: il nome inglese della giapponese
 *   con lo stesso codice, solo se le carte tornano.
 *
 * Le pagine di Limitless restano in una cache nella cartella temporanea.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const TCGdex = require('@tcgdex/sdk').default;

const OUT = path.join(__dirname, '..', 'src', 'catalog', 'english-names.data.ts');
const CACHE_DIR = path.join(os.tmpdir(), 'binder-limitless-pages');
const LIMITLESS = 'https://limitlesstcg.com/cards/jp';
// Espansione TCGdex → codice Limitless, quando non coincidono (vedi card-images.ts).
const LIMITLESS_CODES = { 'SV-P': 'SVP', 'M-P': 'MP' };
// Quota minima di carte con la gemella giapponese coerente per tenere un'espansione cinese.
const ZH_MIN_AGREEMENT = 0.8;
// Quota minima di carte con lo stesso nome giapponese per dire che un codice
// indica la stessa espansione su Limitless e su TCGdex.
const JA_MIN_MATCHING = 0.8;

const setOf = (card) => card.id.slice(0, card.id.length - card.localId.length - 1);
const number = (localId) => String(localId).replace(/^0+(?=\d)/, '');
const sameName = (value) => value.normalize('NFKC').replace(/\s+/g, '');

// Limitless aggiunge il tipo di prodotto: 'XY 拡張パック「ワイルドブレイズ」'.
function sameSetName(limitless, tcgdex) {
  if (!limitless || !tcgdex) return false;
  const quoted = /「(.+)」/.exec(limitless)?.[1];
  return [limitless, quoted].some((name) => name && sameName(name) === sameName(tcgdex));
}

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
      const response = await fetch(url, { headers: { 'User-Agent': 'binder-app name importer' } });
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

// Codice → nome inglese, dall'elenco delle espansioni giapponesi.
async function limitlessSets() {
  const html = await page(LIMITLESS);
  const sets = {};
  const row = /<a href="\/cards\/jp\/([^"?]+)"><img class="set"[^>]*>\s*([^<]+?)\s*</g;
  for (let match; (match = row.exec(html)); ) sets[match[1]] = decode(match[2]);
  return sets;
}

// Numero → nome, dall'elenco delle carte di un'espansione; `setName` è il
// nome giapponese dell'espansione secondo Limitless.
async function limitlessCards(code, english) {
  const html = await page(`${LIMITLESS}/${code}?display=list${english ? '&translate=en' : ''}`);
  const cards = new Map();
  const tooltip = /<span class="card-set" data-tooltip="([^"]*)"><img class="set" alt="([^"]*)"/.exec(html);
  cards.setName = tooltip && tooltip[2] === code ? decode(tooltip[1]) : null;
  const row =
    /<td><a href="\/cards\/jp\/([^/"]+)\/([^"?]+)[^"]*">[^<]*<\/a><\/td>\s*<td><a href="[^"]*">([^<]*)<\/a><\/td>/g;
  for (let match; (match = row.exec(html)); ) {
    if (match[1] === code && !cards.has(number(match[2]))) cards.set(number(match[2]), decode(match[3]));
  }
  return cards;
}

// Il valore più frequente per ogni chiave (a parità, il primo incontrato).
function majority(votes) {
  const result = {};
  for (const [key, counts] of votes) {
    let best = null;
    for (const [value, count] of counts) if (!best || count > best[1]) best = [value, count];
    result[key] = best[0];
  }
  return result;
}
function vote(votes, key, value) {
  const counts = votes.get(key) ?? new Map();
  counts.set(value, (counts.get(value) ?? 0) + 1);
  votes.set(key, counts);
}

async function main() {
  const ja = new TCGdex('ja');
  const zh = new TCGdex('zh-tw');
  const [jaSets, zhSets, jaCards, zhCards, sets] = await Promise.all([
    ja.set.list(),
    zh.set.list(),
    ja.card.list(),
    zh.card.list(),
    limitlessSets(),
  ]);
  console.log(`Limitless: ${Object.keys(sets).length} espansioni giapponesi`);

  // Il nome inglese di un'espansione vale solo se Limitless e TCGdex parlano
  // della stessa: stesso nome giapponese o carte che tornano (alcuni codici
  // sono scambiati, es. BW1a/BW1b).
  const setNames = {};
  const jaSetNames = new Map(jaSets.map((set) => [set.id, set.name]));

  // Carte giapponesi: coppie (nome TCGdex, nome inglese) verificate sul nome giapponese.
  const jaBySet = new Map();
  for (const card of jaCards) {
    const set = setOf(card);
    if (!jaBySet.has(set)) jaBySet.set(set, []);
    jaBySet.get(set).push(card);
  }
  const jaVotes = new Map();
  let paired = 0;
  let checked = 0;
  // Anche le espansioni ancora senza carte su TCGdex: per il nome basta Limitless.
  const covered = jaSets.map((set) => set.id).filter((set) => sets[LIMITLESS_CODES[set] ?? set]);
  for (const set of covered) if (!jaBySet.has(set)) jaBySet.set(set, []);
  await mapLimit(covered, 3, async (set) => {
    const code = LIMITLESS_CODES[set] ?? set;
    const [japanese, english] = await Promise.all([limitlessCards(code, false), limitlessCards(code, true)]);
    let matching = 0;
    for (const card of jaBySet.get(set)) {
      if (sameName(japanese.get(number(card.localId)) ?? '') === sameName(card.name)) matching++;
    }
    const sameSet =
      sameSetName(japanese.setName, jaSetNames.get(set)) ||
      (jaBySet.get(set).length > 0 && matching / jaBySet.get(set).length >= JA_MIN_MATCHING);
    if (sameSet) setNames[`ja:${set}`] = sets[code];
    else console.log(`  ${set}: espansione diversa su Limitless (${sets[code]}), nome escluso`);
    for (const card of jaBySet.get(set)) {
      checked++;
      const key = number(card.localId);
      const theirs = japanese.get(key);
      const translated = english.get(key);
      if (!theirs || !translated || sameName(theirs) !== sameName(card.name)) continue;
      if (translated === theirs) continue; // non tradotta
      vote(jaVotes, card.name, translated);
      paired++;
    }
  });
  const jaNames = majority(jaVotes);
  console.log(
    `Giapponesi: ${paired} carte abbinate su ${checked} in ${covered.length} espansioni, ` +
      `${Object.keys(jaNames).length} nomi distinti`,
  );

  // Carte cinesi: la gemella giapponese con lo stesso id.
  const jaById = new Map(jaCards.map((card) => [card.id, card]));
  const zhPairs = zhCards
    .map((card) => {
      const twin = jaById.get(card.id);
      const english = twin && jaNames[twin.name];
      return english ? { set: setOf(card), name: card.name, english } : null;
    })
    .filter(Boolean);
  const draft = new Map();
  for (const pair of zhPairs) vote(draft, pair.name, pair.english);
  const draftNames = majority(draft);
  const zhTotals = new Map();
  for (const card of zhCards) zhTotals.set(setOf(card), (zhTotals.get(setOf(card)) ?? 0) + 1);
  const agreeing = new Map();
  for (const pair of zhPairs) {
    if (draftNames[pair.name] === pair.english) agreeing.set(pair.set, (agreeing.get(pair.set) ?? 0) + 1);
  }
  const zhAligned = new Set(
    [...zhTotals].filter(([set, total]) => (agreeing.get(set) ?? 0) / total >= ZH_MIN_AGREEMENT).map(([set]) => set),
  );
  const zhVotes = new Map();
  for (const pair of zhPairs) if (zhAligned.has(pair.set)) vote(zhVotes, pair.name, pair.english);
  const zhNames = majority(zhVotes);
  for (const set of zhSets) {
    if (zhAligned.has(set.id) && setNames[`ja:${set.id}`]) setNames[`zh-tw:${set.id}`] = setNames[`ja:${set.id}`];
  }
  console.log(
    `Cinesi: ${zhAligned.size} espansioni su ${zhTotals.size} coerenti con le giapponesi, ` +
      `${Object.keys(zhNames).length} nomi distinti`,
  );

  const sorted = (record) =>
    Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })));
  const json = (value) => JSON.stringify(sorted(value), null, 2);
  fs.writeFileSync(
    OUT,
    [
      '// File generato da scripts/generate-english-names.js: non modificarlo a mano.',
      '// Nomi inglesi (fonte: Limitless TCG) di espansioni e carte giapponesi e cinesi.',
      '',
      '/** Id dell’espansione nell’app ("ja:SV2a", "zh-tw:SV2a") → nome inglese. */',
      `export const ENGLISH_SET_NAMES: Readonly<Record<string, string>> = ${json(setNames)};`,
      '',
      '/** Nome giapponese della carta (come su TCGdex) → nome inglese. */',
      `export const JA_ENGLISH_CARD_NAMES: Readonly<Record<string, string>> = ${json(jaNames)};`,
      '',
      '/** Nome cinese della carta (come su TCGdex) → nome inglese. */',
      `export const ZH_ENGLISH_CARD_NAMES: Readonly<Record<string, string>> = ${json(zhNames)};`,
      '',
    ].join('\n'),
  );
  console.log(`→ ${path.relative(process.cwd(), OUT)} (${Object.keys(setNames).length} espansioni)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
