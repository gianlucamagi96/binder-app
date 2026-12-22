// Carte che su TCGdex mancano, per lingua: espansioni TCGdex completate ed
// espansioni nuove (vedi scripts/generate-*-supplement.js e
// scripts/generate-zh-cn-catalog.js). Il cinese semplificato non è su TCGdex:
// il suo catalogo è tutto qui. Gli id seguono lo schema TCGdex
// ("<espansione>-<numero>"), così binder, wishlist e collezione li trattano
// come le altre carte.
import { cardtraderImage, fallbackCardImage, pokecottageImage } from './card-images';
import { catalogRarity } from './card-rarity';
import type { CatalogLanguage } from './catalog-language';
import { JA_SUPPLEMENT_SETS } from './ja-supplement.data';
import type { SupplementSetRow } from './supplement-row';
import { ZH_CN_CATALOG_SETS } from './zh-cn-catalog.data';
import { ZH_TW_SUPPLEMENT_SETS } from './zh-tw-supplement.data';

const OFFICIAL_JA_IMAGES =
  'https://www.pokemon-card.com/assets/images/card_images/large/';
const LIMITLESS_IMAGES =
  'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpc';
const TCGDEX_ASSETS = 'https://assets.tcgdex.net/';
const SCRYDEX_IMAGES = 'https://images.scrydex.com/pokemon/';

const ROWS: Partial<Record<CatalogLanguage, readonly SupplementSetRow[]>> = {
  ja: JA_SUPPLEMENT_SETS,
  'zh-tw': ZH_TW_SUPPLEMENT_SETS,
  'zh-cn': ZH_CN_CATALOG_SETS,
};

/** Lingue che hanno un supplemento. */
export const SUPPLEMENT_LANGUAGES = Object.keys(ROWS) as CatalogLanguage[];

export type SupplementCard = {
  /** Id TCGdex-style, senza prefisso di lingua ("S4a-191"). */
  id: string;
  setId: string;
  localId: string;
  name: string;
  nameEn?: string;
  image: { low: string | null; high: string | null };
  rarity: string;
  hp: number | null;
  types: string[];
};

export type SupplementSet = {
  id: string;
  /** Aggiunge carte a un'espansione TCGdex invece di esserne una nuova. */
  extendsTcgdex: boolean;
  name: string;
  nameEn?: string;
  releaseDate: string;
  /** Data per ordinare l'elenco quando la fonte non pubblica quella di uscita. */
  sortDate: string;
  /** Carte dell'elenco principale, se diverso dal totale (le rarità segrete lo superano). */
  official?: number;
  serie: { id: string; name: string };
  /** Espansione giapponese con le stesse carte, se nota. */
  japaneseTwin?: string;
  cards: SupplementCard[];
};

function imageOf(
  set: SupplementSetRow,
  value: string,
): SupplementCard['image'] {
  if (!value) return { low: null, high: null };
  // Indirizzo completo (scansioni ufficiali giapponesi delle carte cinesi): una sola risoluzione.
  if (value.startsWith('https://')) return { low: value, high: value };
  // Scrydex: carte appena uscite che le altre fonti non hanno ancora.
  if (value.startsWith('X:')) {
    const base = `${SCRYDEX_IMAGES}${value.slice(2)}`;
    return { low: `${base}/small`, high: `${base}/large` };
  }
  const kind = value[0];
  const rest = value.slice(1);
  if (kind === 'L' && set.limitless) {
    const base = `${LIMITLESS_IMAGES}/${set.limitless}/${set.limitless}_${rest}_R_JP`;
    return { low: `${base}_SM.png`, high: `${base}_LG.png` };
  }
  if (kind === 'T') {
    return {
      low: `${TCGDEX_ASSETS}${rest}/low.webp`,
      high: `${TCGDEX_ASSETS}${rest}/high.webp`,
    };
  }
  if (kind === 'J') {
    // La stessa carta giapponese: del supplemento o con la scansione di Limitless.
    const japanese = supplementCard('ja', rest);
    if (japanese) return japanese.image;
    return {
      low: fallbackCardImage(`ja:${rest}`, 'low'),
      high: fallbackCardImage(`ja:${rest}`, 'high'),
    };
  }
  // Il sito ufficiale ha una sola risoluzione.
  const url = `${set.imageBase ?? OFFICIAL_JA_IMAGES}${value}`;
  return { low: url, high: url };
}

// Senza immagine nel supplemento: quella scaricata da CardTrader, se c'è;
// altrimenti, per il cinese semplificato, la scansione di PokéCottage.
function withDownloaded(
  image: SupplementCard['image'],
  lang: CatalogLanguage,
  cardId: string,
): SupplementCard['image'] {
  if (image.low) return image;
  const appId = `${lang}:${cardId}`;
  const downloaded = cardtraderImage(appId, 'low');
  if (downloaded) return { low: downloaded, high: cardtraderImage(appId, 'high') };
  return {
    low: pokecottageImage(appId, 'low'),
    high: pokecottageImage(appId, 'high'),
  };
}

function parse(set: SupplementSetRow, lang: CatalogLanguage): SupplementSet {
  const cards = set.cards
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [localId, name, nameEn, image, rarity, hp, types] =
        line.split('\t');
      return {
        id: `${set.id}-${localId}`,
        setId: set.id,
        localId,
        name,
        ...(nameEn && { nameEn }),
        image: withDownloaded(
          imageOf(set, image ?? ''),
          lang,
          `${set.id}-${localId}`,
        ),
        // Quella della fonte o, se manca, quella ricavata da un'altra fonte;
        // nelle espansioni di TCGdex con i nomi di TCGdex.
        rarity: catalogRarity({ lang, setId: set.id, localId, rarity, tcgdexSet: set.extendsTcgdex }),
        hp: hp ? Number(hp) : null,
        types: types ? types.split(',') : [],
      };
    });
  return {
    id: set.id,
    extendsTcgdex: set.extendsTcgdex,
    name: set.name,
    ...(set.nameEn && { nameEn: set.nameEn }),
    releaseDate: set.releaseDate,
    sortDate: set.releaseDate || set.sortDate || '',
    ...(set.official && { official: set.official }),
    serie: set.serie,
    ...(set.japaneseTwin && { japaneseTwin: set.japaneseTwin }),
    cards,
  };
}

type Parsed = {
  sets: Map<string, SupplementSet>;
  cards: Map<string, SupplementCard>;
};
const parsed = new Map<CatalogLanguage, Parsed>();

// Dati letti al primo uso, per lingua.
function data(lang: CatalogLanguage): Parsed | undefined {
  const rows = ROWS[lang];
  if (!rows) return undefined;
  let entry = parsed.get(lang);
  if (!entry) {
    entry = { sets: new Map(), cards: new Map() };
    parsed.set(lang, entry);
    for (const row of rows) {
      const set = parse(row, lang);
      entry.sets.set(set.id, set);
      for (const card of set.cards) entry.cards.set(card.id, card);
    }
  }
  return entry;
}

/** Tutte le espansioni del supplemento di una lingua. */
export function supplementSets(lang: CatalogLanguage): SupplementSet[] {
  return [...(data(lang)?.sets.values() ?? [])];
}

/** Espansione del supplemento per id TCGdex ("S4a", "SMP"), se c'è. */
export function supplementSet(
  lang: CatalogLanguage,
  setId: string,
): SupplementSet | undefined {
  return data(lang)?.sets.get(setId);
}

/** Carta del supplemento per id TCGdex ("S4a-191"), se c'è. */
export function supplementCard(
  lang: CatalogLanguage,
  cardId: string,
): SupplementCard | undefined {
  return data(lang)?.cards.get(cardId);
}

/** Ordine di collezione: per numero, con i codici con lettere ("TG03") dopo. */
export function compareLocalIds(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true });
}
