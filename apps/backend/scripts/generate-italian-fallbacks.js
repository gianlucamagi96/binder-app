/*
 * Genera src/catalog/italian-fallbacks.data.ts: immagini e loghi per il
 * catalogo italiano dove TCGdex non li ha in italiano.
 *
 *   node scripts/generate-italian-fallbacks.js
 *
 * Le carte italiane hanno gli stessi id di quelle inglesi (stessa espansione,
 * stesso numero, stessa illustrazione): dove manca la scansione italiana si
 * usa quella inglese di TCGdex, se risponde davvero. Le altre carte senza
 * immagine ripiegano a runtime sulle alternative inglesi (vedi card-images.ts).
 * Allo stesso modo, le espansioni senza logo italiano usano quello inglese.
 * Le espansioni di Pokémon TCG Pocket sono escluse, come nel resto dell'app.
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(
  __dirname,
  '..',
  'src',
  'catalog',
  'italian-fallbacks.data.ts',
);
const API = 'https://api.tcgdex.net/v2';
// https://assets.tcgdex.net/en/<serie>/<espansione>/<numero>
const ASSET = /^https:\/\/assets\.tcgdex\.net\/en\/([^/]+)\/([^/]+)\/[^/]+$/;

async function get(route) {
  const res = await fetch(`${API}${route}`, {
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`TCGdex ${route}: ${res.status}`);
  return res.json();
}

async function responds(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return (await fetch(url, { method: 'HEAD' })).status === 200;
    } catch {
      // rete instabile: si riprova
    }
  }
  return false;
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

const setOf = (card) =>
  card.id.slice(0, card.id.length - card.localId.length - 1);
const numeric = (a, b) => a.localeCompare(b, 'en', { numeric: true });

// { set: "001 002 …" } con i numeri in ordine.
function grouped(entries) {
  const bySet = {};
  for (const [setId, localId] of entries) (bySet[setId] ??= []).push(localId);
  return Object.fromEntries(
    Object.keys(bySet)
      .sort(numeric)
      .map((setId) => [setId, bySet[setId].sort(numeric).join(' ')]),
  );
}

async function main() {
  const [itCards, enCards, itSets, enSets, pocket] = await Promise.all([
    get('/it/cards'),
    get('/en/cards'),
    get('/it/sets'),
    get('/en/sets'),
    get('/en/series/tcgp'),
  ]);
  const excluded = new Set((pocket.sets ?? []).map((set) => set.id));
  const english = new Map(enCards.map((card) => [card.id, card]));

  // Carte: la scansione inglese della stessa carta.
  const candidates = itCards.filter(
    (card) =>
      !card.image &&
      !excluded.has(setOf(card)) &&
      ASSET.test(english.get(card.id)?.image ?? ''),
  );
  const cards = [];
  const series = {};
  await mapLimit(candidates, 8, async (card) => {
    const base = english.get(card.id).image;
    if (!(await responds(`${base}/low.webp`))) return;
    const [, serie, setId] = ASSET.exec(base);
    series[setId] = serie;
    cards.push([setId, card.localId]);
  });
  const missing = itCards.filter(
    (card) => !card.image && !excluded.has(setOf(card)),
  ).length;
  console.log(
    `Carte italiane senza immagine: ${missing}; con la scansione inglese: ${cards.length}`,
  );

  // Loghi: quello inglese della stessa espansione.
  const englishLogos = new Map(
    enSets.filter((set) => set.logo).map((set) => [set.id, set.logo]),
  );
  const logos = {};
  const withoutLogo = itSets.filter(
    (set) => !set.logo && !excluded.has(set.id),
  );
  await mapLimit(withoutLogo, 8, async (set) => {
    const logo = englishLogos.get(set.id);
    if (logo && (await responds(`${logo}.png`))) logos[set.id] = `${logo}.png`;
  });
  console.log(
    `Espansioni italiane senza logo: ${withoutLogo.length}; con il logo inglese: ${Object.keys(logos).length}`,
  );

  const json = (value) => JSON.stringify(value, null, 2);
  const sortedLogos = Object.fromEntries(
    Object.entries(logos).sort(([a], [b]) => numeric(a, b)),
  );
  const sortedSeries = Object.fromEntries(
    Object.entries(series).sort(([a], [b]) => numeric(a, b)),
  );
  fs.writeFileSync(
    OUT,
    [
      '// File generato da scripts/generate-italian-fallbacks.js: non modificarlo a mano.',
      '// Catalogo italiano: dove TCGdex non ha l’immagine o il logo in italiano, quelli inglesi.',
      '',
      '/** Per espansione, i numeri delle carte italiane con la scansione inglese su TCGdex. */',
      `export const IT_FROM_EN_TCGDEX: Readonly<Record<string, string>> = ${json(grouped(cards))};`,
      '',
      '/** Serie della cartella TCGdex inglese di ogni espansione qui sopra. */',
      `export const EN_SERIES: Readonly<Record<string, string>> = ${json(sortedSeries)};`,
      '',
      '/** Logo inglese delle espansioni italiane che non ne hanno uno. */',
      `export const IT_SET_LOGOS: Readonly<Record<string, string>> = ${json(sortedLogos)};`,
      '',
    ].join('\n'),
  );
  console.log(`→ ${path.relative(process.cwd(), OUT)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
