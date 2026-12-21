import {
  JA_SERIES,
  LIMITLESS_JA,
  ZH_FROM_JA_LIMITLESS,
  ZH_FROM_JA_TCGDEX,
} from './asian-fallback-images.data';
import { CARDTRADER_IMAGES } from './cardtrader-images.data';
import { parseCatalogId } from './catalog-language';
import { FALLBACK_CARD_IMAGES } from './fallback-images.data';
import { EN_SERIES, IT_FROM_EN_TCGDEX } from './italian-fallbacks.data';
import { POKECOTTAGE_IMAGES } from './pokecottage-images.data';
import { ZH_TW_OFFICIAL_IMAGES } from './zh-tw-official-images.data';

export type CardImageSize = 'low' | 'high';

/**
 * URL dell'immagine di una carta. Quella di TCGdex se c'è; altrimenti
 * un'alternativa verificata (vedi gli script in scripts/):
 * - inglesi: la stessa carta su pokemontcg.io o Limitless TCG;
 * - italiane: la scansione italiana di PokiFrame, con la stessa carta in
 *   inglese (stesso id) come ripiego;
 * - giapponesi: la scansione di Limitless TCG;
 * - cinesi tradizionali: la scansione del sito ufficiale asia.pokemon-card.com;
 * - cinesi: l'immagine della stessa carta giapponese (stessa illustrazione,
 *   testo in giapponese); per le Gem Pack, la scansione cinese di PokéCottage;
 * - in mancanza d'altro: l'immagine di CardTrader, scaricata e servita dal
 *   frontend (/card-images/…).
 * `appId` è l'id dell'app ("ja:…", "zh-tw:…" per i cataloghi asiatici).
 */
export function cardImageUrl(
  appId: string,
  tcgdexBase: string | null | undefined,
  size: CardImageSize,
): string | null {
  // Le inglesi in tabella vincono anche su un'immagine TCGdex dichiarata: ci
  // sono solo se quell'immagine manca o non esiste (Mew RGB della 30th).
  const { lang, id } = parseCatalogId(appId);
  if (lang === 'en' && FALLBACK_CARD_IMAGES[id])
    return englishFallback(id, size);
  if (tcgdexBase) return `${tcgdexBase}/${size}.webp`;
  return fallbackCardImage(appId, size);
}

export function fallbackCardImage(
  appId: string,
  size: CardImageSize,
): string | null {
  const { lang, id } = parseCatalogId(appId);
  // La scansione ufficiale in cinese vince su CardTrader e sulla gemella giapponese.
  if (lang === 'zh-tw') {
    const official = taiwanOfficialImage(id);
    if (official) return official;
  }
  const downloaded = cardtraderImage(appId, size);
  if (downloaded) return downloaded;
  if (lang === 'en') return englishFallback(id, size);
  if (lang === 'it') return italianFallback(id, size);

  const dash = id.lastIndexOf('-');
  if (dash <= 0) return null;
  const setId = id.slice(0, dash);
  const localId = id.slice(dash + 1);
  if (lang === 'ja') {
    return listed(LIMITLESS_JA, setId, localId)
      ? limitlessUrl(setId, localId, size)
      : null;
  }
  const serie = JA_SERIES[setId];
  if (serie && listed(ZH_FROM_JA_TCGDEX, setId, localId)) {
    return `https://assets.tcgdex.net/ja/${serie}/${setId}/${localId}/${size}.webp`;
  }
  return listed(ZH_FROM_JA_LIMITLESS, setId, localId)
    ? limitlessUrl(setId, localId, size)
    : null;
}

/**
 * Immagine scaricata da CardTrader (scripts/generate-cardtrader-images.js) e
 * servita dal frontend: "low" 245px, "high" 600px, come quelle di TCGdex.
 */
export function cardtraderImage(
  appId: string,
  size: CardImageSize,
): string | null {
  const { lang, id } = parseCatalogId(appId);
  const dash = id.lastIndexOf('-');
  if (dash <= 0) return null;
  const setId = id.slice(0, dash);
  const localId = id.slice(dash + 1);
  return listed(CARDTRADER_IMAGES, `${lang}:${setId}`, localId)
    ? downloadedImage(lang, setId, localId, size)
    : null;
}

function downloadedImage(
  lang: string,
  setId: string,
  localId: string,
  size: CardImageSize,
): string {
  return `/card-images/${lang}/${encodeURIComponent(setId)}/${encodeURIComponent(localId)}/${size}.webp`;
}

// Stesso id in inglese: la scansione TCGdex inglese se c'è, altrimenti le
// alternative delle carte inglesi.
// Scansioni italiane di PokiFrame (pokiframe.com), con gli stessi id di
// TCGdex. Le carica il browser solo quando la carta si vede: il sito ne
// permette l'uso personale ma vieta di scaricarle in blocco, quindi niente
// copie né verifiche preventive. Se una manca, il frontend passa all'immagine
// nel frammento "#fallback=" (mai inviato al server): la stessa carta in inglese.
const POKIFRAME_IT = 'https://cards.happread.com/it';

function italianFallback(id: string, size: CardImageSize): string {
  const scan = `${POKIFRAME_IT}/${encodeURIComponent(id)}.webp`;
  const english = englishTwin(id, size);
  return english ? `${scan}#fallback=${encodeURIComponent(english)}` : scan;
}

function englishTwin(id: string, size: CardImageSize): string | null {
  const dash = id.lastIndexOf('-');
  const setId = id.slice(0, dash);
  const localId = id.slice(dash + 1);
  const serie = EN_SERIES[setId];
  if (dash > 0 && serie && listed(IT_FROM_EN_TCGDEX, setId, localId)) {
    return `https://assets.tcgdex.net/en/${serie}/${setId}/${localId}/${size}.webp`;
  }
  return fallbackCardImage(id, size);
}

function englishFallback(id: string, size: CardImageSize): string | null {
  const small = FALLBACK_CARD_IMAGES[id];
  if (!small) return null;
  if (size === 'low') return small;
  // pokemontcg.io: "<n>.png" / "<n>_hires.png"; scrydex: ".../small" / ".../large";
  // Limitless: "_SM.png" / "_LG.png".
  if (small.endsWith('/small'))
    return `${small.slice(0, -'/small'.length)}/large`;
  if (small.endsWith('_SM.png'))
    return `${small.slice(0, -'_SM.png'.length)}_LG.png`;
  return small.replace(/\.png$/, '_hires.png');
}

// Codici Limitless diversi da quelli TCGdex (le promo).
const LIMITLESS_CODES: Readonly<Record<string, string>> = {
  'SV-P': 'SVP',
  'M-P': 'MP',
};

/** Scansione giapponese su Limitless: "SM" 274px, "LG" 460px; numero senza zeri iniziali. */
function limitlessUrl(
  setId: string,
  localId: string,
  size: CardImageSize,
): string {
  const code = LIMITLESS_CODES[setId] ?? setId;
  const number = localId.replace(/^0+(?=\d)/, '');
  return `https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpc/${code}/${code}_${number}_R_JP_${size === 'low' ? 'SM' : 'LG'}.png`;
}

// Le tabelle elencano i numeri per espansione ("001 002 …"): insiemi costruiti al primo uso.
const lookups = new WeakMap<object, Map<string, Set<string>>>();
const ASIA_TW_IMAGES = 'https://asia.pokemon-card.com/tw/card-img/';
let taiwanImages: Map<string, string> | null = null;

/** Scansione ufficiale taiwanese di una carta che TCGdex ha senza immagine. */
function taiwanOfficialImage(id: string): string | null {
  if (!taiwanImages) {
    taiwanImages = new Map();
    for (const [setId, entries] of Object.entries(ZH_TW_OFFICIAL_IMAGES)) {
      for (const entry of entries.split(' ')) {
        const colon = entry.indexOf(':');
        taiwanImages.set(`${setId}-${entry.slice(0, colon)}`, entry.slice(colon + 1));
      }
    }
  }
  const file = taiwanImages.get(id);
  return file ? `${ASIA_TW_IMAGES}${file}` : null;
}

// Scansioni cinesi di PokéCottage (pokecottage.com) per le carte in cinese
// semplificato senza immagine (Gem Pack, Collect 151). Solo indirizzi: il sito
// permette l'uso personale ma vieta copie e ridistribuzione, quindi le carica il
// browser dalle sue CDN. Da togliere se l'app diventa pubblica o commerciale.
// "M…": immagini delle guide ai master set, in due misure; "S…": Squarespace, una sola.
const POKECOTTAGE_MASTERSETS = 'https://pokecottagecdn.com/mastersets/images/cards/';
const POKECOTTAGE_SQUARESPACE = 'https://images.squarespace-cdn.com/content/';
let pokecottageImages: Map<string, string> | null = null;

/** Scansione cinese di PokéCottage di una carta del catalogo semplificato ("CBB1C-0107"). */
export function pokecottageImage(
  appId: string,
  size: CardImageSize,
): string | null {
  const { lang, id } = parseCatalogId(appId);
  if (lang !== 'zh-cn') return null;
  if (!pokecottageImages) {
    pokecottageImages = new Map();
    for (const [setId, entries] of Object.entries(POKECOTTAGE_IMAGES)) {
      for (const entry of entries.split(' ')) {
        const colon = entry.indexOf(':');
        pokecottageImages.set(`${setId}-${entry.slice(0, colon)}`, entry.slice(colon + 1));
      }
    }
  }
  const image = pokecottageImages.get(id);
  if (!image) return null;
  const rest = image.slice(1);
  if (image[0] === 'M') {
    return `${POKECOTTAGE_MASTERSETS}${rest}__${size === 'low' ? 'thumb' : 'large'}.webp`;
  }
  return `${POKECOTTAGE_SQUARESPACE}${rest}`;
}

function listed(
  table: Readonly<Record<string, string>>,
  setId: string,
  localId: string,
): boolean {
  let bySet = lookups.get(table);
  if (!bySet) {
    bySet = new Map(
      Object.entries(table).map(([set, numbers]) => [
        set,
        new Set(numbers.split(' ')),
      ]),
    );
    lookups.set(table, bySet);
  }
  return bySet.get(setId)?.has(localId) ?? false;
}
