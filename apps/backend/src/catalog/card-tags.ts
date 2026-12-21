// Tag di ricerca automatici delle carte: categoria, tipo, meccanica, rarità
// normalizzata, generazione e regione, forme regionali, Pokémon di un
// allenatore, evoluzioni di Eevee, illustratore, varianti e regolamento.
// Si ricavano dagli attributi di TCGdex (card-attributes.data.ts) e, per le
// carte che non li hanno, dai dati del catalogo (rarità, tipi, nome inglese).
// Ogni tag ha sinonimi in italiano, inglese, giapponese e cinese: sono le
// parole che lo cercano dalla barra di ricerca ("pikachu kanda", "sar fuoco").
import type { CatalogLanguage } from './catalog-language';
import {
  CARD_ATTRIBUTES,
  CARD_ILLUSTRATORS,
  CARD_RARITIES,
  SPECIES_DEX,
} from './card-attributes.data';
import { normalizeText } from './card-search';

export type CardTagGroup =
  | 'category'
  | 'type'
  | 'mechanic'
  | 'rarity'
  | 'pokemon'
  | 'illustrator'
  | 'variant'
  | 'regulation';

export type CardTag = {
  key: string;
  label: string;
  group: CardTagGroup;
  /** Parole da cercare per trovare le carte con questo tag. */
  query: string;
};

type TagDefinition = { label: string; group: CardTagGroup; terms: string[] };

// Il primo termine è quello proposto per la ricerca dal dettaglio della carta.
const DEFINITIONS: Record<string, TagDefinition> = {
  'cat:pokemon': { label: 'Pokémon', group: 'category', terms: ['pokemon', 'ポケモン', '宝可梦', '寶可夢'] },
  'cat:trainer': {
    label: 'Allenatore',
    group: 'category',
    terms: ['allenatore', 'allenatori', 'trainer', 'trainers', 'トレーナー', '训练家', '訓練家'],
  },
  'cat:supporter': { label: 'Aiuto', group: 'category', terms: ['aiuto', 'aiutante', 'supporter', 'サポート', '支援者'] },
  'cat:item': { label: 'Strumento', group: 'category', terms: ['strumento', 'strumenti', 'item', 'items', 'グッズ', '物品'] },
  'cat:tool': {
    label: 'Oggetto Pokémon',
    group: 'category',
    terms: ['oggetto pokemon', 'oggetto', 'pokemon tool', 'tool', 'ポケモンのどうぐ', '宝可梦道具', '寶可夢道具'],
  },
  'cat:stadium': { label: 'Stadio', group: 'category', terms: ['stadio', 'stadium', 'スタジアム', '竞技场', '競技場'] },
  'cat:tm': { label: 'Macchina Tecnica', group: 'category', terms: ['macchina tecnica', 'technical machine'] },
  'cat:energy': { label: 'Energia', group: 'category', terms: ['energia', 'energie', 'energy', 'エネルギー', '能量'] },
  'cat:basic-energy': {
    label: 'Energia base',
    group: 'category',
    terms: ['energia base', 'basic energy', '基本エネルギー', '基本能量'],
  },
  'cat:special-energy': {
    label: 'Energia speciale',
    group: 'category',
    terms: ['energia speciale', 'special energy', '特殊エネルギー', '特殊能量'],
  },

  'type:grass': { label: 'Erba', group: 'type', terms: ['erba', 'grass', '草'] },
  'type:fire': { label: 'Fuoco', group: 'type', terms: ['fuoco', 'fire', '炎', '火'] },
  'type:water': { label: 'Acqua', group: 'type', terms: ['acqua', 'water', '水'] },
  'type:lightning': { label: 'Lampo', group: 'type', terms: ['lampo', 'elettro', 'lightning', 'electric', '雷'] },
  'type:psychic': { label: 'Psico', group: 'type', terms: ['psico', 'psychic', '超'] },
  'type:fighting': { label: 'Lotta', group: 'type', terms: ['lotta', 'fighting', '闘', '斗', '鬥'] },
  'type:darkness': { label: 'Oscurità', group: 'type', terms: ['oscurità', 'buio', 'darkness', 'dark', '悪', '恶', '惡'] },
  'type:metal': { label: 'Metallo', group: 'type', terms: ['metallo', 'acciaio', 'metal', 'steel', '鋼', '钢'] },
  'type:fairy': { label: 'Folletto', group: 'type', terms: ['folletto', 'fairy', 'フェアリー', '妖精'] },
  'type:dragon': { label: 'Drago', group: 'type', terms: ['drago', 'dragon', 'ドラゴン', '龙', '龍'] },
  'type:colorless': { label: 'Incolore', group: 'type', terms: ['incolore', 'colorless', '無色', '无色'] },

  'stage:basic': { label: 'Pokémon Base', group: 'mechanic', terms: ['pokemon base', 'fase base', 'basic', 'たね', '基础'] },
  'stage:1': { label: 'Fase 1', group: 'mechanic', terms: ['fase 1', 'stage 1', 'stage1', '1進化', '1阶进化'] },
  'stage:2': { label: 'Fase 2', group: 'mechanic', terms: ['fase 2', 'stage 2', 'stage2', '2進化', '2阶进化'] },
  'mech:ex': { label: 'ex', group: 'mechanic', terms: ['ex'] },
  'mech:v': { label: 'V', group: 'mechanic', terms: ['v'] },
  'mech:vmax': { label: 'VMAX', group: 'mechanic', terms: ['vmax'] },
  'mech:vstar': { label: 'VSTAR', group: 'mechanic', terms: ['vstar'] },
  'mech:vunion': { label: 'V-UNION', group: 'mechanic', terms: ['v union', 'vunion'] },
  'mech:gx': { label: 'GX', group: 'mechanic', terms: ['gx'] },
  'mech:tagteam': { label: 'TAG TEAM', group: 'mechanic', terms: ['tag team', 'tagteam'] },
  'mech:mega': { label: 'Mega', group: 'mechanic', terms: ['mega', 'mega evoluzione', 'mega evolution', 'メガ', '超级进化'] },
  'mech:break': { label: 'TURBO', group: 'mechanic', terms: ['turbo', 'break'] },
  'mech:levelup': { label: 'LIV.X', group: 'mechanic', terms: ['liv x', 'lv x', 'lvx', 'level up'] },
  'mech:prime': { label: 'Prime', group: 'mechanic', terms: ['prime'] },
  'mech:legend': { label: 'LEGGENDA', group: 'mechanic', terms: ['leggenda', 'legend'] },
  'mech:sp': { label: 'SP', group: 'mechanic', terms: ['sp'] },
  'mech:baby': { label: 'Baby', group: 'mechanic', terms: ['baby', 'bebè'] },
  'mech:restored': { label: 'Ripristinato', group: 'mechanic', terms: ['ripristinato', 'restored'] },
  'mech:radiant': { label: 'Radioso', group: 'mechanic', terms: ['radioso', 'radiant', 'かがやく', '光辉'] },
  'mech:acespec': { label: 'ACE SPEC', group: 'mechanic', terms: ['ace spec', 'acespec'] },

  'rar:common': { label: 'Comune', group: 'rarity', terms: ['comune', 'comuni', 'common', 'コモン'] },
  'rar:uncommon': { label: 'Non comune', group: 'rarity', terms: ['non comune', 'uncommon', 'アンコモン'] },
  'rar:rare': { label: 'Rara', group: 'rarity', terms: ['rara', 'rare', 'レア'] },
  'rar:double': { label: 'Doppia rara', group: 'rarity', terms: ['doppia rara', 'double rare', 'rr'] },
  'rar:triple': { label: 'Tripla rara', group: 'rarity', terms: ['tripla rara', 'triple rare', 'rrr'] },
  'rar:ultra': { label: 'Ultra rara', group: 'rarity', terms: ['ultra rara', 'ultra rare', 'sr'] },
  'rar:illustration': {
    label: 'Rara illustrazione',
    group: 'rarity',
    terms: ['rara illustrazione', 'illustration rare', 'ar', 'art rare'],
  },
  'rar:special-illustration': {
    label: 'Rara illustrazione speciale',
    group: 'rarity',
    terms: ['rara illustrazione speciale', 'special illustration rare', 'sar', 'sir'],
  },
  'rar:secret': { label: 'Rara segreta', group: 'rarity', terms: ['rara segreta', 'segreta', 'secret rare', 'secret', 'ur'] },
  'rar:hyper': {
    label: 'Iper rara (oro)',
    group: 'rarity',
    terms: ['iper rara', 'hyper rare', 'hr', 'gold', 'oro', 'dorata', 'mur', 'mega ultra rare'],
  },
  'rar:shiny': { label: 'Shiny', group: 'rarity', terms: ['shiny', 'cromatico', 'cromatica', 'shiny rare', 'ssr'] },
  'rar:character': {
    label: 'Character rare',
    group: 'rarity',
    terms: ['character rare', 'character super rare', 'chr', 'csr'],
  },
  'rar:amazing': { label: 'Rara fantastica', group: 'rarity', terms: ['rara fantastica', 'amazing rare', 'amazing'] },
  'rar:promo': { label: 'Promo', group: 'rarity', terms: ['promo'] },
  'rar:classic': { label: 'Classic Collection', group: 'rarity', terms: ['classic collection'] },
  'rar:bwr': { label: 'Black White Rare', group: 'rarity', terms: ['black white rare', 'bwr'] },
  'rar:full-art': { label: 'Full art', group: 'rarity', terms: ['full art', 'fullart'] },
  'rar:alt-art': {
    label: 'Alt art',
    group: 'rarity',
    terms: ['alt art', 'arte alternativa', 'alternative art', 'alternate art'],
  },

  'pokemon:eeveelution': {
    label: 'Evoluzioni di Eevee',
    group: 'pokemon',
    terms: ['evoluzioni di eevee', 'evoluzione di eevee', 'eeveelution', 'eeveelutions', 'eevee evolution'],
  },
  'pokemon:regional-form': {
    label: 'Forma regionale',
    group: 'pokemon',
    terms: ['forma regionale', 'forme regionali', 'regional form', 'regional variant'],
  },
  'pokemon:trainer-owned': {
    label: 'Pokémon di un allenatore',
    group: 'pokemon',
    terms: ['pokemon di allenatore', 'pokemon allenatore', 'trainer pokemon', 'trainers pokemon'],
  },

  'var:holo': { label: 'Holo', group: 'variant', terms: ['holo', 'olografica', 'holofoil'] },
  'var:reverse': { label: 'Reverse holo', group: 'variant', terms: ['reverse holo', 'reverse', 'holo reverse'] },
  'var:first-edition': {
    label: 'Prima edizione',
    group: 'variant',
    terms: ['prima edizione', '1a edizione', 'first edition', '1st edition'],
  },
  'var:shadowless': { label: 'Shadowless', group: 'variant', terms: ['shadowless', 'senza ombra'] },
  'var:pokeball': {
    label: 'Reverse Poké Ball',
    group: 'variant',
    terms: ['poke ball', 'pokeball', 'reverse poke ball', 'モンスターボール'],
  },
  'var:masterball': {
    label: 'Reverse Master Ball',
    group: 'variant',
    terms: ['master ball', 'masterball', 'reverse master ball', 'マスターボール'],
  },
  'var:cosmos': { label: 'Cosmos holo', group: 'variant', terms: ['cosmos', 'cosmos holo'] },
  'var:cracked-ice': { label: 'Cracked ice', group: 'variant', terms: ['cracked ice'] },
};

const GENERATIONS: [number, number][] = [
  [1, 151],
  [152, 251],
  [252, 386],
  [387, 493],
  [494, 649],
  [650, 721],
  [722, 809],
  [810, 905],
  [906, 1025],
];
const GENERATION_REGIONS: { key: string; label: string; terms: string[] }[] = [
  { key: 'kanto', label: 'Kanto', terms: ['kanto', 'カントー', '关都', '關都'] },
  { key: 'johto', label: 'Johto', terms: ['johto', 'ジョウト', '城都'] },
  { key: 'hoenn', label: 'Hoenn', terms: ['hoenn', 'ホウエン', '丰缘', '豐緣'] },
  { key: 'sinnoh', label: 'Sinnoh', terms: ['sinnoh', 'シンオウ', '神奥', '神奧'] },
  { key: 'unova', label: 'Unima', terms: ['unima', 'unova', 'イッシュ', '合众', '合眾'] },
  { key: 'kalos', label: 'Kalos', terms: ['kalos', 'カロス', '卡洛斯'] },
  { key: 'alola', label: 'Alola', terms: ['alola', 'alolan', 'アローラ', '阿罗拉', '阿羅拉'] },
  { key: 'galar', label: 'Galar', terms: ['galar', 'galarian', 'ガラル', '伽勒尔', '伽勒爾'] },
  { key: 'paldea', label: 'Paldea', terms: ['paldea', 'paldean', 'パルデア', '帕底亚', '帕底亞'] },
];
for (const [index, region] of GENERATION_REGIONS.entries()) {
  const n = index + 1;
  DEFINITIONS[`gen:${n}`] = {
    label: `${n}ª generazione`,
    group: 'pokemon',
    terms: [`gen ${n}`, `gen${n}`, `generazione ${n}`, `generation ${n}`, `第${n}世代`],
  };
  DEFINITIONS[`region:${region.key}`] = { label: region.label, group: 'pokemon', terms: region.terms };
}
DEFINITIONS['region:hisui'] = { label: 'Hisui', group: 'pokemon', terms: ['hisui', 'hisuian', 'ヒスイ', '洗翠'] };
const HISUI_DEX: [number, number] = [899, 905];
const EEVEELUTIONS = new Set([134, 135, 136, 196, 197, 470, 471, 700]);
const REGIONAL_FORMS: Record<string, string> = {
  alolan: 'alola',
  galarian: 'galar',
  hisuian: 'hisui',
  paldean: 'paldea',
};
for (const mark of ['D', 'E', 'F', 'G', 'H', 'I', 'J', 'K']) {
  const m = mark.toLowerCase();
  DEFINITIONS[`reg:${mark}`] = {
    label: `Regolamento ${mark}`,
    group: 'regulation',
    terms: [`regolamento ${m}`, `reg ${m}`, `regulation ${m}`, `regulation mark ${m}`],
  };
}

const CATEGORY: Record<string, string[]> = {
  P: ['cat:pokemon'],
  S: ['cat:trainer', 'cat:supporter'],
  I: ['cat:trainer', 'cat:item'],
  T: ['cat:trainer', 'cat:tool'],
  D: ['cat:trainer', 'cat:stadium'],
  M: ['cat:trainer', 'cat:tm'],
  A: ['cat:trainer'],
  E: ['cat:energy', 'cat:basic-energy'],
  X: ['cat:energy', 'cat:special-energy'],
};
const TYPE_LETTERS: Record<string, string> = {
  G: 'grass',
  R: 'fire',
  W: 'water',
  L: 'lightning',
  P: 'psychic',
  F: 'fighting',
  D: 'darkness',
  M: 'metal',
  Y: 'fairy',
  N: 'dragon',
  C: 'colorless',
};
const TYPE_NAMES: Record<string, string> = {
  grass: 'grass',
  fire: 'fire',
  water: 'water',
  lightning: 'lightning',
  psychic: 'psychic',
  fighting: 'fighting',
  darkness: 'darkness',
  metal: 'metal',
  fairy: 'fairy',
  dragon: 'dragon',
  colorless: 'colorless',
};
const STAGES: Record<string, string[]> = {
  B: ['stage:basic'],
  '1': ['stage:1'],
  '2': ['stage:2'],
  X: ['mech:vmax'],
  S: ['mech:vstar'],
  M: ['mech:mega'],
  L: ['mech:levelup'],
  K: ['mech:break'],
  U: ['mech:vunion'],
  R: ['mech:restored'],
  b: ['mech:baby'],
};
const SUFFIXES: Record<string, string[]> = {
  e: ['mech:ex'],
  E: ['mech:ex'],
  V: ['mech:v'],
  G: ['mech:gx'],
  T: ['mech:gx', 'mech:tagteam'],
  s: ['mech:sp'],
  p: ['mech:prime'],
  l: ['mech:legend'],
};
const VARIANTS: Record<string, string> = {
  h: 'var:holo',
  r: 'var:reverse',
  f: 'var:first-edition',
  w: 'var:shadowless',
  b: 'var:pokeball',
  m: 'var:masterball',
  c: 'var:cosmos',
  i: 'var:cracked-ice',
};

const FULL_ART = ['rar:full-art'];
const ALT_ART = ['rar:full-art', 'rar:alt-art'];
// Rarità di TCGdex (inglese e asiatiche), codici giapponesi e simboli cinesi.
const RARITIES: Record<string, string[]> = {
  common: ['rar:common'],
  c: ['rar:common'],
  '●': ['rar:common'],
  uncommon: ['rar:uncommon'],
  u: ['rar:uncommon'],
  '◆': ['rar:uncommon'],
  rare: ['rar:rare'],
  r: ['rar:rare'],
  '★': ['rar:rare'],
  'holo rare': ['rar:rare', 'var:holo'],
  'rare holo': ['rar:rare', 'var:holo'],
  'rare holo lv.x': ['rar:rare', 'var:holo', 'mech:levelup'],
  'rare prime': ['rar:rare', 'mech:prime'],
  legend: ['mech:legend'],
  'double rare': ['rar:double'],
  rr: ['rar:double'],
  '★★': ['rar:double'],
  'holo rare v': ['rar:double', 'var:holo', 'mech:v'],
  'holo rare vmax': ['rar:double', 'var:holo', 'mech:vmax'],
  'holo rare vstar': ['rar:double', 'var:holo', 'mech:vstar'],
  'triple rare': ['rar:triple'],
  rrr: ['rar:triple'],
  'ultra rare': ['rar:ultra', ...FULL_ART],
  sr: ['rar:ultra', ...FULL_ART],
  'full art trainer': ['rar:ultra', ...FULL_ART],
  'illustration rare': ['rar:illustration', ...ALT_ART],
  ar: ['rar:illustration', ...ALT_ART],
  'special illustration rare': ['rar:special-illustration', ...ALT_ART],
  sar: ['rar:special-illustration', ...ALT_ART],
  'secret rare': ['rar:secret', ...FULL_ART],
  ur: ['rar:secret', 'rar:hyper', ...FULL_ART],
  'hyper rare': ['rar:hyper', ...FULL_ART],
  hr: ['rar:hyper', ...FULL_ART],
  'mega hyper rare': ['rar:hyper', 'mech:mega', ...FULL_ART],
  'mega ultra rare': ['rar:hyper', 'mech:mega', ...FULL_ART],
  mur: ['rar:hyper', 'mech:mega', ...FULL_ART],
  'mega attack rare': ['mech:mega'],
  'shiny rare': ['rar:shiny'],
  'shiny rare v': ['rar:shiny', 'mech:v'],
  'shiny rare vmax': ['rar:shiny', 'mech:vmax'],
  'shiny ultra rare': ['rar:shiny', ...FULL_ART],
  'rare shining': ['rar:shiny'],
  s: ['rar:shiny'],
  ssr: ['rar:shiny', ...FULL_ART],
  'character rare': ['rar:character', ...ALT_ART],
  chr: ['rar:character', ...ALT_ART],
  'character super rare': ['rar:character', ...ALT_ART],
  csr: ['rar:character', ...ALT_ART],
  'amazing rare': ['rar:amazing'],
  'radiant rare': ['mech:radiant'],
  'ace spec rare': ['mech:acespec'],
  ace: ['mech:acespec'],
  promo: ['rar:promo'],
  pr: ['rar:promo'],
  'classic collection': ['rar:classic'],
  'black white rare': ['rar:bwr'],
  bwr: ['rar:bwr'],
};

/** Parole di un illustratore che non servono a cercarlo. */
const ILLUSTRATOR_STOPWORDS = new Set([
  'inc',
  'ltd',
  'co',
  'the',
  'and',
  'graphics',
  'studio',
  'studios',
  'design',
  'works',
  'illust',
  'art',
  'team',
  'pokemon',
  'creatures',
]);

const TAG_GROUP_FOR_LANG: Record<CatalogLanguage, string> = {
  en: 'intl',
  it: 'intl',
  ja: 'asia',
  'zh-tw': 'asia',
  'zh-cn': 'zh-cn',
};

const parsedSets = new Map<string, Map<string, string>>();

/** Riga di attributi di una carta (id senza prefisso di lingua), se nota. */
function attributesOf(lang: CatalogLanguage, setId: string, localId: string): string | undefined {
  const group = TAG_GROUP_FOR_LANG[lang];
  const key = `${group}\u0000${setId}`;
  let set = parsedSets.get(key);
  if (!set) {
    set = new Map();
    for (const line of (CARD_ATTRIBUTES[group]?.[setId] ?? '').split('\n')) {
      const cut = line.indexOf('|');
      if (cut > 0) set.set(line.slice(0, cut), line.slice(cut + 1));
    }
    parsedSets.set(key, set);
  }
  return set.get(localId);
}

export type CardTagSource = {
  lang: CatalogLanguage;
  /** Id TCGdex-style senza prefisso di lingua ("sv3pt5-25"). */
  id: string;
  localId: string;
  /** Nome inglese della carta, se noto: forme regionali, allenatori, specie. */
  englishName?: string | null;
  /** Dati del catalogo per le carte senza attributi TCGdex. */
  rarity?: string | null;
  types?: string[] | null;
  hp?: number | null;
};

const OWNER = /^(.+?)['’]s\s/;
const REGIONAL = /\b(alolan|galarian|hisuian|paldean)\s/i;
const NAME_SUFFIXES: [RegExp, string[]][] = [
  [/\s(ex)$/, ['mech:ex']],
  [/[\s-](EX)$/, ['mech:ex']],
  [/[\s-]GX$/, ['mech:gx']],
  [/\sVMAX$/, ['mech:vmax']],
  [/\sVSTAR$/, ['mech:vstar']],
  [/\sV$/, ['mech:v']],
  [/\sBREAK$/, ['mech:break']],
  [/\sLV\.?X$/i, ['mech:levelup']],
];

/** Numero di Pokédex dal nome inglese di una carta ("Alolan Vulpix V" → 37). */
export function dexFromEnglishName(name: string): number | null {
  const cleaned = name
    .replace(/\s*&.*$/, '')
    .replace(OWNER, '')
    .replace(/^(?:mega|m|dark|light|shining|radiant|alolan|galarian|hisuian|paldean)\s+/i, '')
    .replace(/[\s-]+(?:ex|EX|GX|V|VMAX|VSTAR|V-UNION|BREAK|LV\.?X|Prime|LEGEND|δ|★|◇|☆)$/u, '')
    .trim()
    .toLowerCase();
  return SPECIES_DEX[cleaned] ?? null;
}

/** Chiavi dei tag automatici di una carta. */
export function cardTagKeys(source: CardTagSource): string[] {
  const keys = new Set<string>();
  const add = (list: readonly string[] | undefined) => list?.forEach((key) => keys.add(key));
  const setId = source.id.slice(0, source.id.length - source.localId.length - 1);
  const row = attributesOf(source.lang, setId, source.localId);
  const dex = new Set<number>();
  let pokemon = false;
  let illustrator = '';

  if (row) {
    const [category, types, stage, suffix, rarity, dexIds, illustratorIndex, regulation, variants] =
      row.split('|');
    add(CATEGORY[category]);
    pokemon = category === 'P';
    for (const letter of types ?? '') if (TYPE_LETTERS[letter]) keys.add(`type:${TYPE_LETTERS[letter]}`);
    add(STAGES[stage]);
    add(SUFFIXES[suffix]);
    if (rarity) add(RARITIES[(CARD_RARITIES[Number(rarity)] ?? '').toLowerCase()]);
    for (const id of (dexIds ?? '').split(',')) if (id) dex.add(Number(id));
    if (illustratorIndex) illustrator = CARD_ILLUSTRATORS[Number(illustratorIndex)] ?? '';
    if (regulation && DEFINITIONS[`reg:${regulation}`]) keys.add(`reg:${regulation}`);
    for (const code of variants ?? '') if (VARIANTS[code]) keys.add(VARIANTS[code]);
  }
  // Dati del catalogo: unici per le carte fuori da TCGdex, la rarità del
  // cinese semplificato è già nella riga.
  if (!row) {
    if (source.rarity) add(RARITIES[source.rarity.trim().toLowerCase()]);
    for (const type of source.types ?? []) {
      const key = TYPE_NAMES[type.toLowerCase()];
      if (key) keys.add(`type:${key}`);
    }
    if (source.hp || source.types?.length) pokemon = true;
  }

  const english = source.englishName?.trim() ?? '';
  if (english) {
    if (dex.size === 0 && (pokemon || !row)) {
      const species = dexFromEnglishName(english);
      if (species) {
        dex.add(species);
        pokemon = true;
      }
    }
    if (pokemon) {
      if (!row) for (const [pattern, list] of NAME_SUFFIXES) if (pattern.test(english)) add(list);
      if (/^(?:mega|m)\s/i.test(english)) keys.add('mech:mega');
      const regional = REGIONAL.exec(english);
      if (regional) {
        keys.add('pokemon:regional-form');
        keys.add(`region:${REGIONAL_FORMS[regional[1].toLowerCase()]}`);
      }
      const owner = OWNER.exec(english);
      if (owner) {
        keys.add('pokemon:trainer-owned');
        keys.add(`owner:${owner[1].trim()}`);
      }
    }
  }
  if (pokemon) keys.add('cat:pokemon');

  for (const id of dex) {
    const generation = GENERATIONS.findIndex(([from, to]) => id >= from && id <= to);
    if (generation >= 0) {
      keys.add(`gen:${generation + 1}`);
      keys.add(`region:${GENERATION_REGIONS[generation].key}`);
    }
    if (id >= HISUI_DEX[0] && id <= HISUI_DEX[1]) keys.add('region:hisui');
    if (EEVEELUTIONS.has(id)) keys.add('pokemon:eeveelution');
  }

  for (const name of illustrator.split(/\s*(?:,|&|\/|\band\b)\s*/)) {
    if (name.trim()) keys.add(`illus:${name.trim()}`);
  }
  return [...keys];
}

/** Parole (normalizzate) che cercano un tag. */
export function tagTerms(key: string): string[] {
  const definition = DEFINITIONS[key];
  if (definition) return definition.terms.map(normalizeText).filter(Boolean);
  if (key.startsWith('illus:')) {
    const full = normalizeText(key.slice('illus:'.length));
    const words = full
      .split(' ')
      .filter(
        (word) =>
          word.length >= 3 &&
          !ILLUSTRATOR_STOPWORDS.has(word) &&
          !/^\d+$/.test(word) &&
          // Una parola che è anche un Pokémon cercherebbe l'illustratore al posto della specie.
          SPECIES_DEX[word] === undefined,
      );
    return [...new Set([full, ...words])].filter(Boolean);
  }
  if (key.startsWith('owner:')) {
    const owner = normalizeText(key.slice('owner:'.length));
    // "Team Rocket" si trova anche con "rocket".
    const short = owner.replace(/^team\s+/, '');
    return [...new Set([owner, short])].filter(Boolean);
  }
  return [];
}

/** Il tag con l'etichetta da mostrare e le parole con cui cercarlo. */
export function describeTag(key: string): CardTag | null {
  const definition = DEFINITIONS[key];
  if (definition) {
    return { key, label: definition.label, group: definition.group, query: definition.terms[0] };
  }
  if (key.startsWith('illus:')) {
    const name = key.slice('illus:'.length);
    return { key, label: name, group: 'illustrator', query: name };
  }
  if (key.startsWith('owner:')) {
    const owner = key.slice('owner:'.length);
    return { key, label: `Pokémon di ${owner}`, group: 'pokemon', query: owner };
  }
  return null;
}

const GROUP_ORDER: CardTagGroup[] = [
  'category',
  'type',
  'mechanic',
  'rarity',
  'pokemon',
  'illustrator',
  'variant',
  'regulation',
];

/** Tag da mostrare, nell'ordine dei gruppi. */
export function describeTags(keys: readonly string[]): CardTag[] {
  return keys
    .map(describeTag)
    .filter((tag): tag is CardTag => tag !== null)
    .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
}
