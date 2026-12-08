/*
 * Genera src/catalog/set-logos.data.ts: i loghi delle espansioni che TCGdex
 * non ha.
 *
 *   node scripts/generate-set-logos.js
 *
 * - Inglese: il dataset aperto di pokemontcg.io (github.com/PokemonTCG/
 *   pokemon-tcg-data), collegato per id, nome, o sigla ufficiale e data.
 * - Giapponese: le espansioni giapponesi di Scrydex (che ospita anche le
 *   immagini di pokemontcg.io), collegate per nome giapponese, letto dalla
 *   pagina di ogni espansione (in cache nella cartella temporanea). Se due
 *   espansioni hanno lo stesso nome vince quella con il codice affine; senza
 *   nome uguale vale il codice, ma solo se quel logo non spetta già a un'altra
 *   espansione per nome (alcune sigle sono scambiate tra le fonti: XY8a/XY8b).
 * - Le espansioni cinesi usano a runtime il logo della stessa espansione
 *   giapponese (vedi src/catalog/set-logos.ts).
 * Ogni indirizzo viene verificato prima di essere scritto.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadDataFile, mapLimit, sameName, tcgdexSets } = require('./supplement-common');

const OUT = path.join(__dirname, '..', 'src', 'catalog', 'set-logos.data.ts');
const PTCG_SETS = 'https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/sets/en.json';
const SCRYDEX = 'https://scrydex.com/pokemon';
const PAGE_CACHE = path.join(os.tmpdir(), 'binder-scrydex-pages');
const scrydexLogo = (id) => `https://images.scrydex.com/pokemon/${id}-logo/logo`;
// Date entro cui una sigla uguale indica la stessa espansione.
const MAX_DAYS_APART = 45;
// Codici delle promo giapponesi su Scrydex.
const JA_PROMOS = {
  'M-P': 'mp',
  'SV-P': 'svp',
  'S-P': 'swshp',
  'SM-P': 'smp',
  SMP: 'smp',
  'XY-P': 'xyp',
  XYP: 'xyp',
  'BW-P': 'bwp',
  BWP: 'bwp',
  'DPt-P': 'ptp',
  DPtP: 'ptp',
  'DP-P': 'dpp',
  DPP: 'dpp',
};

const slug = (value) =>
  String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
// "xy11c_ja" → "xy11", "swsh8a_ja" → "swsh8": il codice senza le lettere finali.
const codeStem = (id) => id.replace(/_ja$/, '').replace(/[a-z]+$/, '');
const days = (a, b) =>
  Math.abs(new Date(a.replace(/\//g, '-')) - new Date(b.replace(/\//g, '-'))) / 864e5;

async function text(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (binder-app catalog importer)' },
  });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.text();
}

async function exists(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { method: 'HEAD' });
      if (response.status === 404 || response.status === 403) return false;
      if (response.ok) return (response.headers.get('content-type') ?? '').startsWith('image/');
    } catch {
      // rete instabile: si riprova
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
  }
  return false;
}

// Codice dell'app → id Scrydex: "S12a" → "swsh12a", "SV2a" → "sv2a", "S-P" → "swshp".
function scrydexCandidates(id) {
  const lower = id.toLowerCase();
  const list = [JA_PROMOS[id], lower.replace(/-/g, '')];
  if (/^s\d/.test(lower)) list.push(`swsh${lower.slice(1)}`);
  return [...new Set(list.filter(Boolean))].map((value) => `${value}_ja`);
}

// Pagina di un'espansione Scrydex (in cache): il nome giapponese è nei dati incorporati.
async function scrydexExpansion(slugName, id) {
  fs.mkdirSync(PAGE_CACHE, { recursive: true });
  const file = path.join(PAGE_CACHE, `${id}.html`);
  let html = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (!html) {
    html = await text(`${SCRYDEX}/expansions/${slugName}/${id}`);
    fs.writeFileSync(file, html);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  const json = /data-terminal-trigger-json-value="(\{[^"]*\})"/.exec(html)?.[1];
  if (!json) return null;
  const data = JSON.parse(json.replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  return { id, name: data.name ?? '' };
}

async function englishLogos(logos) {
  const [english, ptcgSets] = await Promise.all([tcgdexSets('en'), text(PTCG_SETS).then(JSON.parse)]);
  const missing = english.filter((set) => !set.logo);
  let found = 0;
  await mapLimit(missing, 6, async (set) => {
    const byId = ptcgSets.find((other) => other.id === set.id);
    const byName = ptcgSets.filter((other) => slug(other.name) === slug(set.name));
    const byCode = ptcgSets.filter(
      (other) =>
        set.abbreviation &&
        other.ptcgoCode?.toUpperCase() === set.abbreviation.toUpperCase() &&
        set.releaseDate &&
        days(other.releaseDate, set.releaseDate) <= MAX_DAYS_APART,
    );
    // Con la stessa sigla per più espansioni ("30C"): quella che contiene tutte le parole del nome.
    const words = slug(set.name).split('-');
    const byWords = byCode.filter((other) =>
      words.every((word) => slug(other.name).split('-').includes(word)),
    );
    const match =
      byId ??
      (byName.length === 1 ? byName[0] : null) ??
      (byCode.length === 1 ? byCode[0] : null) ??
      (byWords.length === 1 ? byWords[0] : null);
    const url = match?.images?.logo;
    if (url && (await exists(url))) {
      logos[`en:${set.id}`] = url;
      found++;
    }
  });
  console.log(`Inglese: ${missing.length} senza logo su TCGdex, trovati ${found}`);
}

async function japaneseLogos(logos) {
  const listing = await text(`${SCRYDEX}/jp/expansions`);
  const scrydex = new Map(); // id → slug del nome inglese (per l'indirizzo della pagina)
  for (const match of listing.matchAll(/href="\/pokemon\/expansions\/([^/"]+)\/([^"]+_ja)"/g)) {
    if (!scrydex.has(match[2])) scrydex.set(match[2], match[1]);
  }
  const pages = [];
  await mapLimit([...scrydex], 4, async ([id, slugName]) => {
    const page = await scrydexExpansion(slugName, id).catch(() => null);
    if (page?.name) pages.push(page);
  });
  const byJapaneseName = new Map();
  for (const page of pages) {
    const key = sameName(page.name);
    byJapaneseName.set(key, [...(byJapaneseName.get(key) ?? []), page]);
  }

  // Espansioni giapponesi dell'app con carte (TCGdex elenca anche segnaposto vuoti).
  const { JA_SUPPLEMENT_SETS } = loadDataFile('ja-supplement.data');
  const japanese = new Map(); // id → nomi giapponesi
  for (const set of await tcgdexSets('ja')) {
    if (set.cards.length) japanese.set(set.id, [set.name]);
  }
  for (const set of JA_SUPPLEMENT_SETS) {
    japanese.set(set.id, [...new Set([...(japanese.get(set.id) ?? []), set.name])]);
  }

  // Per nome giapponese; un logo reclamato da più espansioni va a quella con il codice affine.
  const claims = new Map(); // id Scrydex → espansioni dell'app
  for (const [id, names] of japanese) {
    const candidates = [...new Set(names.flatMap((name) => byJapaneseName.get(sameName(name)) ?? []))];
    const page =
      candidates.length === 1
        ? candidates[0]
        : candidates.find((candidate) => scrydexCandidates(id).includes(candidate.id));
    if (page) claims.set(page.id, [...(claims.get(page.id) ?? []), id]);
  }
  const assigned = new Map(); // id dell'app → id Scrydex
  for (const [pageId, ids] of claims) {
    const winners =
      ids.length === 1 ? ids : ids.filter((id) => id.toLowerCase().startsWith(codeStem(pageId)));
    if (winners.length === 1) assigned.set(winners[0], pageId);
  }
  // Per codice, se quel logo non è già di un'altra espansione per nome.
  for (const id of japanese.keys()) {
    if (assigned.has(id)) continue;
    const pageId = scrydexCandidates(id).find((candidate) => scrydex.has(candidate) && !claims.has(candidate));
    if (pageId) assigned.set(id, pageId);
  }

  let found = 0;
  await mapLimit([...assigned], 6, async ([id, pageId]) => {
    if (await exists(scrydexLogo(pageId))) {
      logos[`ja:${id}`] = scrydexLogo(pageId);
      found++;
    }
  });
  console.log(
    `Giapponese: ${japanese.size} espansioni, Scrydex ${scrydex.size} (${pages.length} con nome), loghi trovati ${found}`,
  );
}

async function main() {
  const logos = {};
  await englishLogos(logos);
  await japaneseLogos(logos);
  const sorted = Object.fromEntries(
    Object.entries(logos).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })),
  );
  fs.writeFileSync(
    OUT,
    [
      '// File generato da scripts/generate-set-logos.js: non modificarlo a mano.',
      '// Loghi delle espansioni che TCGdex non ha: pokemontcg.io (inglese) e Scrydex',
      '// (giapponese). Chiave: "<lingua>:<id espansione>".',
      '',
      `export const SET_LOGOS: Readonly<Record<string, string>> = ${JSON.stringify(sorted, null, 2)};`,
      '',
    ].join('\n'),
  );
  console.log(`→ ${path.relative(process.cwd(), OUT)} (${Object.keys(sorted).length} loghi)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
