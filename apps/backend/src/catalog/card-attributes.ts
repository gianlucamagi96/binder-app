// Attributi TCGdex delle carte (card-attributes.data.ts), letti per espansione
// al primo uso: li usano i tag di ricerca e il catalogo (rarità e tipi).
import type { CatalogLanguage } from './catalog-language';
import { CARD_ATTRIBUTES, CARD_RARITIES } from './card-attributes.data';

const GROUP_FOR_LANG: Record<CatalogLanguage, string> = {
  en: 'intl',
  it: 'intl',
  ja: 'asia',
  'zh-tw': 'asia',
  'zh-cn': 'zh-cn',
};

// Lettere dei tipi nelle righe di attributi.
const TYPE_NAMES: Record<string, string> = {
  G: 'Grass',
  R: 'Fire',
  W: 'Water',
  L: 'Lightning',
  P: 'Psychic',
  F: 'Fighting',
  D: 'Darkness',
  M: 'Metal',
  Y: 'Fairy',
  N: 'Dragon',
  C: 'Colorless',
};

const parsedSets = new Map<string, Map<string, string>>();

/**
 * Riga di attributi di una carta (id senza prefisso di lingua), se nota:
 * categoria|tipi|stadio|suffisso|rarità|pokédex|illustratore|regolamento|varianti.
 */
export function attributesOf(lang: CatalogLanguage, setId: string, localId: string): string | undefined {
  const group = GROUP_FOR_LANG[lang];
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

/** Rarità di TCGdex, vuota se TCGdex non la indica. */
export function attributeRarity(lang: CatalogLanguage, setId: string, localId: string): string {
  const index = attributesOf(lang, setId, localId)?.split('|')[4];
  return index ? (CARD_RARITIES[Number(index)] ?? '') : '';
}

/** Tipi di TCGdex ("Grass", "Fire"…). */
export function attributeTypes(lang: CatalogLanguage, setId: string, localId: string): string[] {
  const letters = attributesOf(lang, setId, localId)?.split('|')[1] ?? '';
  return [...letters].map((letter) => TYPE_NAMES[letter]).filter((type): type is string => Boolean(type));
}
