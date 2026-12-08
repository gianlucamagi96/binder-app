/*
 * Genera src/catalog/fallback-images.data.ts: per le carte inglesi che su
 * TCGdex non hanno immagine, l'immagine della stessa carta su pokemontcg.io.
 *
 *   node scripts/generate-fallback-images.js
 *
 * Una carta si abbina solo se espansione, numero (o, nelle Classic Collection
 * con numerazione diversa, un nome unico nell'espansione) e nome coincidono, e
 * se entrambe le risoluzioni dell'immagine rispondono 200. I dati delle carte
 * arrivano da github.com/PokemonTCG/pokemon-tcg-data.
 */
const fs = require('fs');
const path = require('path');
const TCGdex = require('@tcgdex/sdk').default;

const DATA = 'https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master';
const OUT = path.join(__dirname, '..', 'src', 'catalog', 'fallback-images.data.ts');

// Espansione TCGdex → espansione pokemontcg.io, quando l'id non è lo stesso.
const SET_MAP = {
  'sm7.5': 'sm75',
  'sm3.5': 'sm35',
  'swsh12.5gg': 'swsh12pt5gg',
  'swsh4.5sv': 'swsh45sv',
  cel25cc: 'cel25c',
  '2011bw': 'mcd11',
  '2012bw': 'mcd12',
  '2014xy': 'mcd14',
  '2015xy': 'mcd15',
  '2016xy': 'mcd16',
  '2017sm': 'mcd17',
  '2018sm': 'mcd18',
  '2019sm': 'mcd19',
  '2021swsh': 'mcd21',
  '2022swsh': 'mcd22',
  bog: 'bp',
  'tk-ex-latia': 'tk1a',
  'tk-ex-latio': 'tk1b',
  'tk-ex-p': 'tk2a',
  'tk-ex-m': 'tk2b',
  hgssp: 'hsp',
  '30th-c': 'me55c',
  '30th': 'me55',
  exu: 'ex10',
};

// Espansioni numerate diversamente su pokemontcg.io: lì si abbina per nome.
// Non nelle promo, dove lo stesso nome è su carte diverse.
const RENUMBERED = new Set(['cel25cc', '30th-c', 'exu']);

const IMAGE = /^https:\/\/images\.(pokemontcg\.io\/.+\.png|scrydex\.com\/pokemon\/.+\/small)$/;
// Seconda fonte, per le carte che pokemontcg.io non ha (promo MEP e SVP
// recenti, energie): le scansioni inglesi di Limitless TCG, per sigla
// ufficiale dell'espansione e numero a tre cifre ("MEP_001").
const LIMITLESS_EN = 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci';
const largeOf = (small) => {
  if (small.endsWith('/small')) return `${small.slice(0, -'/small'.length)}/large`;
  if (small.endsWith('_R_EN_SM.png')) return small.replace(/_SM\.png$/, '_LG.png');
  return small.replace(/\.png$/, '_hires.png');
};

const normNumber = (n) => String(n).toUpperCase().replace(/^([A-Z]*)0+(\d)/, '$1$2');
const normName = (n) =>
  String(n)
    .replace(/^Basic /i, '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const sameName = (a, b) => {
  const x = normName(a);
  const y = normName(b);
  return x === y || x.startsWith(y) || y.startsWith(x);
};

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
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
      while (next < items.length) await fn(items[next++]);
    }),
  );
}

async function brokenRecentImages(sdk, allCards) {
  const cutoff = new Date(Date.now() - 2 * 365 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const recent = new Set();
  await mapLimit(await sdk.set.list(), 8, async (resume) => {
    const set = await sdk.set.get(resume.id).catch(() => null);
    if (set && set.releaseDate >= cutoff) recent.add(set.id);
  });
  const toCheck = allCards.filter(
    (card) => card.image && recent.has(card.id.slice(0, card.id.length - card.localId.length - 1)),
  );
  const broken = [];
  await mapLimit(toCheck, 12, async (card) => {
    if (!(await responds(`${card.image}/low.webp`))) broken.push(card);
  });
  return broken;
}

async function main() {
  const ptcgSets = new Set((await getJson(`${DATA}/sets/en.json`)).map((set) => set.id));
  const sdk = new TCGdex('en');
  const allCards = await sdk.card.list();
  const missing = allCards.filter((card) => !card.image);
  // TCGdex a volte dichiara un'immagine che non esiste ancora (succede con le
  // carte appena uscite, come le Mew RGB della 30th Celebration): nelle
  // espansioni degli ultimi due anni si controlla che risponda.
  const broken = await brokenRecentImages(sdk, allCards);
  console.log(`Immagini TCGdex dichiarate ma assenti: ${broken.length} (${broken.map((c) => c.id).join(', ')})`);
  missing.push(...broken);
  const bySet = new Map();
  for (const card of missing) {
    const setId = card.id.slice(0, card.id.length - card.localId.length - 1);
    if (!bySet.has(setId)) bySet.set(setId, []);
    bySet.get(setId).push(card);
  }

  const candidates = [];
  for (const [setId, cards] of bySet) {
    const ptcgId = SET_MAP[setId] ?? (ptcgSets.has(setId) ? setId : null);
    if (!ptcgId) continue;
    let ptcgCards;
    try {
      ptcgCards = await getJson(`${DATA}/cards/en/${ptcgId}.json`);
    } catch (error) {
      console.warn(`${setId} → ${ptcgId}: ${error.message}`);
      continue;
    }
    const byNumber = new Map(ptcgCards.map((card) => [normNumber(card.number), card]));
    const numeric = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true });
    for (const card of cards) {
      let match = byNumber.get(normNumber(card.localId));
      if (!(match && sameName(match.name, card.name)) && RENUMBERED.has(setId)) {
        // Numerazioni diverse (Classic Collection), dalla regola più stretta:
        // 1. stesso nome; più carte omonime (le due metà di una LEGEND) si
        //    abbinano nell'ordine dei numeri, se sono tante quante da entrambe le parti;
        // 2. nome che ne prolunga un altro ("Palkia" → "Palkia LV.X"), se unico da entrambe le parti.
        const key = normName(card.name);
        const theirs = ptcgCards.filter((p) => normName(p.name) === key).sort((a, b) => numeric(a.number, b.number));
        const ours = cards.filter((o) => normName(o.name) === key).sort((a, b) => numeric(a.localId, b.localId));
        match = theirs.length > 0 && theirs.length === ours.length ? theirs[ours.indexOf(card)] : undefined;
        if (!match) {
          const similar = ptcgCards.filter((p) => sameName(p.name, card.name));
          const ourSimilar = cards.filter((o) => sameName(o.name, card.name));
          if (similar.length === 1 && ourSimilar.length === 1) match = similar[0];
        }
      }
      const small = match?.images?.small;
      if (match && sameName(match.name, card.name) && small && IMAGE.test(small)) {
        candidates.push([card.id, small]);
      }
    }
  }

  const verified = [];
  await mapLimit(candidates, 12, async ([id, small]) => {
    if ((await responds(small)) && (await responds(largeOf(small)))) verified.push([id, small]);
  });

  // Le carte rimaste: Limitless TCG, se l'espansione ha una sigla ufficiale.
  const done = new Set(verified.map(([id]) => id));
  const abbreviations = new Map();
  const leftovers = missing.filter((card) => !done.has(card.id));
  await mapLimit(leftovers, 8, async (card) => {
    const setId = card.id.slice(0, card.id.length - card.localId.length - 1);
    if (!abbreviations.has(setId)) {
      abbreviations.set(setId, sdk.set.get(setId).then((set) => set?.abbreviation?.official ?? null, () => null));
    }
    const code = await abbreviations.get(setId);
    if (!code) return;
    const number = card.localId.replace(/^([A-Za-z]*)0*(\d+)$/, (_, prefix, digits) => prefix + digits.padStart(3, '0'));
    const small = `${LIMITLESS_EN}/${code}/${code}_${number}_R_EN_SM.png`;
    if ((await responds(small)) && (await responds(largeOf(small)))) verified.push([card.id, small]);
  });
  console.log(`Da Limitless TCG: ${verified.length - done.size}`);
  verified.sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));

  const lines = verified.map(([id, small]) => `  ${JSON.stringify(id)}: ${JSON.stringify(small)},`);
  fs.writeFileSync(
    OUT,
    [
      '// File generato da scripts/generate-fallback-images.js: non modificarlo a mano.',
      '// Carte inglesi senza immagine su TCGdex, o con una immagine dichiarata ma assente,',
      '// → immagine piccola su pokemontcg.io o Limitless TCG. Se una carta è qui, vale questa.',
      `// ${verified.length} carte su ${missing.length} senza immagine.`,
      'export const FALLBACK_CARD_IMAGES: Readonly<Record<string, string>> = {',
      ...lines,
      '};',
      '',
    ].join('\n'),
  );
  console.log(`${verified.length} immagini su ${missing.length} carte senza immagine → ${path.relative(process.cwd(), OUT)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
