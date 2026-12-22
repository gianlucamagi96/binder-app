/*
 * Funzioni comuni ai generatori dei supplementi di catalogo
 * (generate-zh-tw-supplement.js, generate-zh-cn-catalog.js).
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const TCGdex = require('@tcgdex/sdk').default;

// Simbolo di rarità stampato sulla carta; i codici dal significato incerto restano vuoti.
const TYPE_NULL_RARITY = {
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

/** Solo lettere e cifre: "DPBP#269" → "DPBP269", "－ / 093" → "093". */
const cleanLocalId = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .replace(/[^A-Za-z0-9]/g, '');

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

async function retry(label, fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= 3) throw new Error(`${label}: ${error}`);
      await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1)));
    }
  }
}

/** Espansioni TCGdex di una lingua con le loro carte (numero e nome). */
async function tcgdexSets(lang) {
  const sdk = new TCGdex(lang);
  const resumes = await retry(`TCGdex ${lang}`, () => sdk.set.list());
  const sets = [];
  await mapLimit(resumes, 4, async (resume) => {
    const set = await retry(`TCGdex ${lang} ${resume.id}`, () => sdk.set.get(resume.id));
    if (!set) return;
    const abbreviation = set.abbreviation?.official ?? null;
    sets.push({
      id: set.id,
      name: set.name,
      abbreviation,
      releaseDate: set.releaseDate ?? '',
      logo: set.logo ?? null,
      official: set.cardCount?.official ?? 0,
      serie: { id: set.serie?.id ?? '', name: set.serie?.name ?? '' },
      cards: (set.cards ?? []).map((card) => ({
        localId: card.localId,
        name: card.name,
        image: card.image ?? null,
      })),
    });
  });
  return sets;
}

/** Quota di numeri con lo stesso nome nei due elenchi (sul più corto). */
function agreement(ours, theirs) {
  if (ours.length === 0 || theirs.size === 0) return 0;
  let same = 0;
  for (const card of ours) {
    if (sameName(theirs.get(numberKey(card.localId))?.name) === sameName(card.name)) same++;
  }
  return same / Math.min(ours.length, theirs.size);
}

/** Clona (o aggiorna) un repository git, eventualmente solo alcune cartelle. */
function ensureRepo(url, dir, { sparse, branch, keep } = {}) {
  if (!fs.existsSync(path.join(dir, '.git'))) {
    const args = ['clone', '--depth', '1'];
    if (branch) args.push('--branch', branch);
    if (sparse) args.push('--filter=blob:none', '--sparse');
    execFileSync('git', [...args, url, dir], { stdio: 'inherit' });
  } else if (!keep) {
    execFileSync('git', ['-C', dir, 'pull', '--depth', '1'], { stdio: 'inherit' });
  }
  if (sparse) execFileSync('git', ['-C', dir, 'sparse-checkout', 'add', ...sparse], { stdio: 'inherit' });
}

/**
 * Scrive un file *.data.ts con le espansioni: una riga per carta con numero,
 * nome, nome inglese, immagine, rarità, PS, tipi (separati da tab).
 */
function writeSupplement(out, { header, constant, sets }) {
  const clean = (value) => String(value ?? '').replace(/[\t\n`$\\]/g, ' ');
  const rows = (cards) =>
    cards
      .map((card) =>
        [card.localId, card.name, card.nameEn ?? '', card.image ?? '', card.rarity ?? '', card.hp ?? '', (card.types ?? []).join(',')]
          .map(clean)
          .join('\t'),
      )
      .join('\n');
  const body = sets
    .map(({ cards, ...meta }) => `  {\n    ${JSON.stringify(meta).slice(1, -1)},\n    cards: \`${rows(cards)}\`,\n  },`)
    .join('\n');
  fs.writeFileSync(
    out,
    [
      ...header.map((line) => `// ${line}`),
      '',
      "import type { SupplementSetRow } from './supplement-row';",
      '',
      `export const ${constant}: readonly SupplementSetRow[] = [`,
      body,
      '];',
      '',
    ].join('\n'),
  );
  console.log(`→ ${path.relative(process.cwd(), out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
}

/**
 * Costanti di un file *.data.ts generato (solo letterali: basta togliere
 * import di tipi e annotazioni).
 */
function loadDataFile(name) {
  const source = fs
    .readFileSync(path.join(__dirname, '..', 'src', 'catalog', `${name}.ts`), 'utf8')
    .replace(/^import type .*$/gm, '')
    .replace(/^export const (\w+)\s*:[^=]+=/gm, 'exports.$1 =');
  const exports = {};
  new Function('exports', source)(exports);
  return exports;
}

/** Dizionari dei nomi inglesi delle espansioni giapponesi (TCGdex e supplemento). */
function japaneseSetEnglishNames() {
  const { ENGLISH_SET_NAMES } = loadDataFile('english-names.data');
  const { JA_SUPPLEMENT_SETS } = loadDataFile('ja-supplement.data');
  const names = new Map();
  for (const [key, name] of Object.entries(ENGLISH_SET_NAMES)) {
    if (key.startsWith('ja:')) names.set(key.slice(3).toUpperCase(), name);
  }
  for (const set of JA_SUPPLEMENT_SETS) {
    if (set.nameEn && !names.has(set.id.toUpperCase())) names.set(set.id.toUpperCase(), set.nameEn);
  }
  return names;
}

// Suffissi di meccanica in caratteri latini anche sulle carte asiatiche.
const MECHANIC_SUFFIX = /^(.*?[^A-Za-z\s])\s*(ex|EX|GX|V|VMAX|VSTAR|V-UNION|BREAK)$/;

/** Nome inglese da un dizionario generato, anche con il suffisso di meccanica. */
function dictionaryName(name, names) {
  const direct = names[name] ?? names[name.normalize('NFKC')];
  if (direct) return direct;
  const suffixed = MECHANIC_SUFFIX.exec(name);
  const base = suffixed && names[suffixed[1].trim()];
  return base ? `${base} ${suffixed[2]}` : null;
}

/** Chiave di confronto per i nomi inglesi ("Team Rocket's" = "team rockets"). */
const englishKey = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Carte giapponesi per espansione: numero → { id, nome inglese, immagine }.
async function japaneseCards() {
  const TCGDEX_ASSETS_ROOT = 'https://assets.tcgdex.net/';
  const { JA_ENGLISH_CARD_NAMES } = loadDataFile('english-names.data');
  const { JA_SUPPLEMENT_SETS } = loadDataFile('ja-supplement.data');
  const { LIMITLESS_JA } = loadDataFile('asian-fallback-images.data');
  const limitless = new Map(Object.entries(LIMITLESS_JA).map(([set, numbers]) => [set, new Set(numbers.split(' '))]));
  const englishOf = (name) => dictionaryName(name, JA_ENGLISH_CARD_NAMES);

  const response = await fetch('https://api.tcgdex.net/v2/ja/cards');
  if (!response.ok) throw new Error(`TCGdex ja: ${response.status}`);
  const sets = new Map();
  const add = (setId, localId, card) => {
    const cards = sets.get(setId) ?? new Map();
    if (!cards.has(numberKey(localId))) cards.set(numberKey(localId), card);
    sets.set(setId, cards);
  };
  for (const card of await response.json()) {
    const setId = card.id.slice(0, card.id.lastIndexOf('-'));
    let image = '';
    if (card.image?.startsWith(TCGDEX_ASSETS_ROOT)) image = `T${card.image.slice(TCGDEX_ASSETS_ROOT.length)}`;
    else if (limitless.get(setId)?.has(card.localId)) image = `J${card.id}`;
    add(setId, card.localId, { english: englishOf(card.name), image });
  }
  for (const set of JA_SUPPLEMENT_SETS) {
    for (const line of set.cards.split('\n').filter(Boolean)) {
      const [localId, name, nameEn, image] = line.split('\t');
      add(set.id, localId, { english: nameEn || englishOf(name), image: image ? `J${set.id}-${localId}` : '' });
    }
  }
  return sets;
}

module.exports = {
  TYPE_NULL_RARITY,
  dictionaryName,
  englishKey,
  japaneseCards,
  agreement,
  cleanLocalId,
  ensureRepo,
  japaneseSetEnglishNames,
  loadDataFile,
  mapLimit,
  numberKey,
  quoted,
  sameName,
  tcgdexSets,
  writeSupplement,
};
