// Lingue del catalogo consultabili dall'app. L'inglese resta il default;
// l'italiano ha le stesse espansioni e gli stessi numeri dell'inglese, con i
// nomi italiani; giapponese, cinese tradizionale (Taiwan e Hong Kong) e cinese
// semplificato (Cina continentale) hanno espansioni proprie, con nomi solo
// nella loro lingua. Il cinese semplificato non è su TCGdex: il catalogo è locale.
export const CATALOG_LANGUAGES = ['en', 'it', 'ja', 'zh-tw', 'zh-cn'] as const;
export type CatalogLanguage = (typeof CATALOG_LANGUAGES)[number];

/** Lingue servite da TCGdex. */
export type TcgdexLanguage = Exclude<CatalogLanguage, 'zh-cn'>;
export function isTcgdexLanguage(lang: CatalogLanguage): lang is TcgdexLanguage {
  return lang !== 'zh-cn';
}

/**
 * Cataloghi con le stesse espansioni e gli stessi id di TCGdex in inglese
 * (inglese e italiano): ne condividono le esclusioni (Pocket) e, dove manca,
 * l'immagine.
 */
export function isInternationalLanguage(lang: CatalogLanguage): lang is 'en' | 'it' {
  return lang === 'en' || lang === 'it';
}

/** Lingua della carta (attributo dello slot) per le carte di ogni catalogo. */
export const CARD_LANGUAGE_OF_CATALOG = {
  en: null,
  it: 'IT',
  ja: 'JA',
  'zh-tw': 'ZH',
  'zh-cn': 'ZH',
} as const;

// Hiragana, katakana (anche a mezza larghezza) e ideogrammi CJK (kanji e hanzi).
const CJK_SCRIPT = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;

/** La query è scritta in giapponese o cinese: si cerca direttamente per nome. */
export function isCjkQuery(query: string): boolean {
  return CJK_SCRIPT.test(query);
}

// Espansioni promo nei nomi TCGdex: "SVP Black Star Promos", "W Promotional",
// "スカーレット&バイオレット プロモカード", "特典卡 朱&紫".
const PROMO_SET_NAME = /promo|プロモ|特典/i;

/** L'espansione raccoglie carte promo: si trova anche cercando "promo". */
export function isPromoSet(name: string): boolean {
  return PROMO_SET_NAME.test(name);
}

/** Chiave di cache: l'inglese conserva le chiavi storiche, le altre lingue un suffisso. */
export function languageCacheKey(base: string, lang: CatalogLanguage): string {
  return lang === 'en' ? base : `${base}:${lang}`;
}

/**
 * Numeri di Pokédex nell'ordine in cui compaiono, senza duplicati, fino a
 * `max`: dalle carte inglesi trovate per nome alle specie da cercare in
 * giapponese.
 */
export function distinctDexIds(dexIdLists: (number[] | undefined)[], max: number): number[] {
  const seen = new Set<number>();
  for (const list of dexIdLists) {
    for (const id of list ?? []) {
      if (seen.size >= max) return [...seen];
      seen.add(id);
    }
  }
  return [...seen];
}

/** Ordine stabile con le carte che hanno un'immagine in testa. */
export function imagesFirst<T extends { image?: string | null }>(cards: T[]): T[] {
  return cards
    .map((card, index) => ({ card, index }))
    .sort((a, b) => Number(!a.card.image) - Number(!b.card.image) || a.index - b.index)
    .map(({ card }) => card);
}

// Id usati dall'app per carte ed espansioni. L'inglese usa l'id TCGdex così
// com'è (i dati salvati finora restano validi); le altre lingue hanno un
// prefisso, per esempio "it:sv03.5-025", "ja:SV2a-025", "ja:SV2a",
// "zh-tw:S8b-001" o "zh-cn:CSV10.5C-001". Gli id TCGdex non contengono ":",
// quindi non ci sono ambiguità.
const QUALIFIED_ID = /^(it|ja|zh-tw|zh-cn):(.+)$/;

export type CatalogRef = { lang: CatalogLanguage; id: string };

export function qualifyCatalogId(id: string, lang: CatalogLanguage): string {
  return lang === 'en' ? id : `${lang}:${id}`;
}

export function parseCatalogId(appId: string): CatalogRef {
  const match = QUALIFIED_ID.exec(appId);
  return match ? { lang: match[1] as CatalogLanguage, id: match[2] } : { lang: 'en', id: appId };
}

/** Indirizzo REST TCGdex di una carta, a partire dall'id dell'app. */
export function tcgdexCardUrl(appId: string): string {
  const { lang, id } = parseCatalogId(appId);
  return `https://api.tcgdex.net/v2/${lang}/cards/${encodeURIComponent(id)}`;
}

// Suffissi di meccanica scritti in caratteri latini anche sulle carte
// giapponesi e cinesi ("ピカチュウex", "リザードンVMAX", "皮卡丘ex").
const MECHANIC_SUFFIX = /(?:^|[^A-Za-z])(ex|EX|GX|V|VMAX|VSTAR|V-UNION|BREAK|LV\.X|δ)$/;

/**
 * Nome con cui i venditori elencano una carta giapponese o cinese: il nome
 * inglese della specie più l'eventuale suffisso (ex, V, VMAX…) del nome originale.
 */
export function listingNameForAsianCard(localName: string, speciesName: string | null) {
  if (!speciesName) return localName;
  const suffix = MECHANIC_SUFFIX.exec(localName.trim())?.[1];
  return suffix ? `${speciesName} ${suffix}` : speciesName;
}

/** Il nome più corto tra quelli delle carte di una specie è di solito quello base. */
export function baseSpeciesName(names: string[]): string | null {
  return names.reduce<string | null>(
    (best, name) => (best === null || name.length < best.length ? name : best),
    null,
  );
}
