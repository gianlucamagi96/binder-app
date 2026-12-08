// Nomi inglesi di carte ed espansioni giapponesi e cinesi, da mostrare sopra
// il nome originale. I dizionari sono generati da
// scripts/generate-english-names.js; qui solo le regole per i nomi che non ci
// sono così come sono (energie base, suffissi di meccanica, note tra parentesi).
import { parseCatalogId, type CatalogLanguage } from './catalog-language';
import {
  ENGLISH_SET_NAMES,
  JA_ENGLISH_CARD_NAMES,
  ZH_ENGLISH_CARD_NAMES,
} from './english-names.data';
import { supplementCard, supplementSet } from './catalog-supplement';

// Il nome ha caratteri giapponesi o cinesi: altrimenti è già leggibile.
const CJK = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;

// Tipi delle energie base, con i nomi ufficiali inglesi.
const ENERGY_TYPES: Record<string, string> = {
  草: 'Grass',
  炎: 'Fire',
  火: 'Fire',
  水: 'Water',
  雷: 'Lightning',
  超: 'Psychic',
  闘: 'Fighting',
  鬥: 'Fighting',
  悪: 'Darkness',
  惡: 'Darkness',
  鋼: 'Metal',
  フェアリー: 'Fairy',
  妖精: 'Fairy',
};
// "基本草エネルギー", "基本【雷】能量".
const BASIC_ENERGY = /^基本【?(.+?)】?(?:エネルギー|能量)$/;

// Suffissi scritti in caratteri latini anche sulle carte asiatiche.
const MECHANIC_SUFFIX = /^(.*?[^A-Za-z\s])\s*(ex|EX|GX|V|VMAX|VSTAR|V-UNION|BREAK|LV\.X|δ)$/;
// Note tra parentesi: "博士的研究(木蘭博士)", "老大的指令（坂木）".
const PARENTHESIS = /^(.+?)\s*[(（][^()（）]*[)）]$/;
// Promo giapponesi con un nome descrittivo, senza traduzione ufficiale nelle
// fonti: "ポンチョを着たピカチュウ" = la Pikachu con il poncho.
const DESCRIPTIVE: readonly [RegExp, string][] = [[/^ポンチョを着た(.+)$/, 'Poncho-wearing']];
// Nomi di specie in katakana (almeno 3 caratteri) nel dizionario giapponese,
// dal più lungo: per trovare la specie dentro un nome che non si sa tradurre.
const KATAKANA_NAME = /^[ァ-ヶー]{3,}$/;
let japaneseSpecies: [string, string][] | null = null;
function speciesIn(name: string): string | undefined {
  japaneseSpecies ??= Object.entries(JA_ENGLISH_CARD_NAMES)
    .filter(([japanese, english]) => KATAKANA_NAME.test(japanese) && /^[A-Za-z][A-Za-z.' -]*$/.test(english))
    .sort((a, b) => b[0].length - a[0].length);
  return japaneseSpecies.find(([japanese]) => name.includes(japanese))?.[1];
}

function dictionary(lang: CatalogLanguage) {
  if (lang === 'ja') return JA_ENGLISH_CARD_NAMES;
  if (lang === 'zh-tw') return ZH_ENGLISH_CARD_NAMES;
  return null;
}

function lookup(name: string, names: Readonly<Record<string, string>>): string | undefined {
  const direct = names[name] ?? names[name.normalize('NFKC')];
  if (direct) return direct;

  const energy = BASIC_ENERGY.exec(name.normalize('NFKC'));
  if (energy && ENERGY_TYPES[energy[1]]) return `Basic ${ENERGY_TYPES[energy[1]]} Energy`;

  const suffixed = MECHANIC_SUFFIX.exec(name);
  if (suffixed) {
    const base = names[suffixed[1].trim()];
    if (base) return `${base} ${suffixed[2]}`;
  }

  for (const [pattern, prefix] of DESCRIPTIVE) {
    const described = pattern.exec(name);
    const base = described && lookup(described[1], names);
    if (base) return `${prefix} ${base}`;
  }

  const noted = PARENTHESIS.exec(name);
  if (noted) return lookup(noted[1], names);
  return undefined;
}

/** Nome inglese di una carta giapponese o cinese, se noto. */
export function englishCardName(name: string, lang: CatalogLanguage): string | undefined {
  const names = dictionary(lang);
  if (!names || !CJK.test(name)) return undefined;
  const english = lookup(name.trim(), names);
  return english && english !== name ? english : undefined;
}

/**
 * Testo inglese con cui trovare una carta nella ricerca: il nome inglese se
 * noto, altrimenti (solo giapponese) la specie contenuta nel nome, così
 * "pikachu" trova anche le promo con nomi descrittivi non tradotti.
 */
export function englishSearchAlias(name: string, lang: CatalogLanguage): string | undefined {
  const english = englishCardName(name, lang);
  if (english || lang !== 'ja' || !CJK.test(name)) return english;
  return speciesIn(name.normalize('NFKC'));
}

/** Nome inglese di un'espansione giapponese o cinese (id TCGdex), se noto. */
export function englishSetName(setId: string, lang: CatalogLanguage): string | undefined {
  if (lang === 'en') return undefined;
  return ENGLISH_SET_NAMES[`${lang}:${setId}`] ?? supplementSet(lang, setId)?.nameEn;
}

/** Aggiunge `nameEn` dove serve, senza toccare gli altri campi. */
export function withEnglishName<T extends { name: string }>(
  item: T,
  english: string | undefined,
): T & { nameEn?: string } {
  return english ? { ...item, nameEn: english } : item;
}

/**
 * Carta con il nome inglese suo e della sua espansione. Per le carte dei
 * supplementi vale quello della fonte (Limitless, dataset cinese), poi il
 * dizionario.
 */
export function localizeCard<
  T extends { id: string; name: string; set?: { id: string; name: string } | null },
>(card: T, lang: CatalogLanguage): T & { nameEn?: string } {
  if (lang === 'en') return card;
  const set = card.set ? withEnglishName(card.set, englishSetName(card.set.id, lang)) : card.set;
  const known = supplementCard(lang, parseCatalogId(card.id).id)?.nameEn;
  return withEnglishName({ ...card, set }, known ?? englishCardName(card.name, lang));
}
