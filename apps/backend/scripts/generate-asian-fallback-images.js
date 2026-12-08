/*
 * Genera src/catalog/asian-fallback-images.data.ts: immagini alternative per
 * le carte giapponesi e cinesi che su TCGdex non hanno immagine.
 *
 *   node scripts/generate-asian-fallback-images.js
 *
 * - Giapponesi: la scansione di Limitless TCG (limitlesstcg.com), solo se
 *   risponde davvero.
 * - Cinesi: l'immagine della stessa carta giapponese, da TCGdex o Limitless.
 *   È la stessa illustrazione con il testo in giapponese. Stessa espansione e
 *   numero non bastano: devono coincidere categoria e illustratore e, per i
 *   Pokémon, PS, tipi, ritirata e attacchi (costo e danni). Le promo sono
 *   escluse: in Giappone e a Taiwan hanno numerazioni diverse.
 *
 * I dettagli delle carte TCGdex restano in una cache nella cartella temporanea,
 * così una seconda esecuzione è veloce.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const TCGdex = require('@tcgdex/sdk').default;

const OUT = path.join(__dirname, '..', 'src', 'catalog', 'asian-fallback-images.data.ts');
const CACHE = path.join(os.tmpdir(), 'binder-tcgdex-card-cache-v2.json');
const LIMITLESS = 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpc';
// Espansione TCGdex → codice Limitless, quando non coincidono (vedi card-images.ts).
const LIMITLESS_CODES = { 'SV-P': 'SVP', 'M-P': 'MP' };

const limitlessUrl = (setId, localId) => {
  const code = LIMITLESS_CODES[setId] ?? setId;
  return `${LIMITLESS}/${code}/${code}_${String(localId).replace(/^0+(?=\d)/, '')}_R_JP_SM.png`;
};
const setOf = (card) => card.id.slice(0, card.id.length - card.localId.length - 1);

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

const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};
async function detail(sdk, lang, id) {
  const key = `${lang}:${id}`;
  if (!(key in cache)) {
    const card = await sdk.card.get(id).catch(() => null);
    cache[key] = card ? fingerprint(card) : null;
  }
  return cache[key];
}

// Dati che non dipendono dalla lingua. Nei cataloghi asiatici spesso mancano
// numero di Pokédex e categoria: senza dati sufficienti la carta non si abbina.
function fingerprint(card) {
  return {
    category: card.category ?? null,
    illustrator: card.illustrator ?? null,
    dexId: (card.dexId ?? []).join(','),
    hp: card.hp ?? null,
    types: (card.types ?? []).join(','),
    retreat: card.retreat ?? null,
    attacks: (card.attacks ?? [])
      .map((attack) => `${(attack.cost ?? []).length}:${attack.damage ?? ''}`)
      .join('|'),
    trainerType: card.trainerType ?? null,
    energyType: card.energyType ?? null,
  };
}

function sameCard(a, b) {
  if (!a || !b || !a.category || !a.illustrator) return false;
  if (JSON.stringify(a) !== JSON.stringify(b)) return false;
  // Un Pokémon si riconosce da PS e attacchi; Allenatori ed Energie dal tipo.
  if (a.category === 'Pokemon') return a.hp !== null && a.attacks !== '';
  return Boolean(a.trainerType || a.energyType);
}

const isPromo = (setId) => /-P$/.test(setId);

// { set: "001 002 …" } con i numeri in ordine.
function grouped(entries) {
  const bySet = {};
  for (const [setId, localId] of entries) (bySet[setId] ??= []).push(localId);
  const sorted = Object.keys(bySet).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return Object.fromEntries(
    sorted.map((setId) => [
      setId,
      bySet[setId].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).join(' '),
    ]),
  );
}

async function main() {
  const ja = new TCGdex('ja');
  const zh = new TCGdex('zh-tw');
  const jaCards = await ja.card.list();
  const zhCards = await zh.card.list();
  const jaById = new Map(jaCards.map((card) => [card.id, card]));

  // Giapponesi senza immagine: Limitless.
  const jaMissing = jaCards.filter((card) => !card.image);
  const limitlessOk = new Set();
  await mapLimit(jaMissing, 8, async (card) => {
    if (await responds(limitlessUrl(setOf(card), card.localId))) limitlessOk.add(card.id);
  });
  console.log(`Giapponesi: ${limitlessOk.size} su ${jaMissing.length} senza immagine`);

  // Cinesi senza immagine: la stessa carta giapponese, se ha un'immagine.
  const candidates = zhCards.filter((card) => {
    if (card.image || isPromo(setOf(card))) return false;
    const twin = jaById.get(card.id);
    return twin && (twin.image || limitlessOk.has(twin.id));
  });
  const zhTcgdex = [];
  const zhLimitless = [];
  const series = {};
  let done = 0;
  await mapLimit(candidates, 6, async (card) => {
    const [mine, theirs] = await Promise.all([detail(zh, 'zh-tw', card.id), detail(ja, 'ja', card.id)]);
    if (++done % 500 === 0) {
      console.log(`  cinesi: ${done}/${candidates.length}`);
      fs.writeFileSync(CACHE, JSON.stringify(cache));
    }
    if (!sameCard(mine, theirs)) return;
    const twin = jaById.get(card.id);
    if (twin.image) {
      // https://assets.tcgdex.net/ja/<serie>/<set>/<numero>
      series[setOf(card)] = twin.image.split('/').slice(-3)[0];
      zhTcgdex.push([setOf(card), card.localId]);
    } else {
      zhLimitless.push([setOf(card), card.localId]);
    }
  });
  fs.writeFileSync(CACHE, JSON.stringify(cache));
  const zhMissing = zhCards.filter((card) => !card.image).length;
  console.log(
    `Cinesi: ${zhTcgdex.length + zhLimitless.length} su ${zhMissing} senza immagine ` +
      `(${candidates.length} con una gemella giapponese illustrata)`,
  );

  const json = (value) => JSON.stringify(value, null, 2);
  fs.writeFileSync(
    OUT,
    [
      '// File generato da scripts/generate-asian-fallback-images.js: non modificarlo a mano.',
      '// Per espansione, i numeri delle carte senza immagine su TCGdex che ne hanno una altrove.',
      '',
      '/** Giapponesi con scansione su Limitless TCG. */',
      `export const LIMITLESS_JA: Readonly<Record<string, string>> = ${json(grouped([...limitlessOk].map((id) => [setOf(jaById.get(id)), jaById.get(id).localId])))};`,
      '',
      '/** Cinesi: la gemella giapponese ha l’immagine su TCGdex (serie della cartella TCGdex). */',
      `export const ZH_FROM_JA_TCGDEX: Readonly<Record<string, string>> = ${json(grouped(zhTcgdex))};`,
      `export const JA_SERIES: Readonly<Record<string, string>> = ${json(series)};`,
      '',
      '/** Cinesi: la gemella giapponese ha la scansione su Limitless TCG. */',
      `export const ZH_FROM_JA_LIMITLESS: Readonly<Record<string, string>> = ${json(grouped(zhLimitless))};`,
      '',
    ].join('\n'),
  );
  console.log(`→ ${path.relative(process.cwd(), OUT)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
