import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import {
  CARD_LANGUAGE_OF_CATALOG,
  isInternationalLanguage,
  listingNameForAsianCard,
  parseCatalogId,
  tcgdexCardUrl,
} from '../catalog/catalog-language';
import { englishCardName } from '../catalog/english-names';
import { supplementCard, supplementSet } from '../catalog/catalog-supplement';
import { TcgdexService } from '../catalog/tcgdex.service';
import { RedisService } from '../redis/redis.service';
import { searchQuery, websiteQuery, type PriceFilters } from './attribute-filter';
import { EBAY_CARD_CATEGORY, EbayClient } from './ebay.client';
import { collectorNumber, summarizeListings, type CardIdentity } from './listing-filter';
import type { CardmarketPrices, CardPrices, TcgplayerPrices } from './pricing.types';

const CACHE_TTL_SECONDS = 60 * 60 * 6;
// Se eBay non risponde si riprova presto.
const DEGRADED_TTL_SECONDS = 60 * 5;
const TIMEOUT_MS = 8000;

const EBAY_DOMAINS: Record<string, string> = {
  EBAY_IT: 'www.ebay.it',
  EBAY_DE: 'www.ebay.de',
  EBAY_FR: 'www.ebay.fr',
  EBAY_ES: 'www.ebay.es',
  EBAY_GB: 'www.ebay.co.uk',
  EBAY_US: 'www.ebay.com',
};

type RawPrices = Record<string, unknown>;

export type TcgdexCard = {
  name: string;
  /** Nome inglese già noto (carte giapponesi del supplemento). */
  nameEn?: string;
  localId: string;
  dexId?: number[];
  set: { name: string; cardCount?: { official?: number } };
  pricing?: { cardmarket?: RawPrices | null; tcgplayer?: RawPrices | null };
};

// TCGdex usa 0 anche per "dato assente".
const amount = (value: unknown) => (typeof value === 'number' && value > 0 ? value : null);
const text = (value: unknown) => (typeof value === 'string' ? value : null);

// La reverse ha su Cardmarket le sue colonne "-holo" (foil).
export function toCardmarket(
  raw: RawPrices | null | undefined,
  foil = false,
): CardmarketPrices | null {
  if (!raw) return null;
  const suffix = foil ? '-holo' : '';
  const prices = {
    low: amount(raw[`low${suffix}`]),
    trend: amount(raw[`trend${suffix}`]),
    avg7: amount(raw[`avg7${suffix}`]),
    avg30: amount(raw[`avg30${suffix}`]),
  };
  if (Object.values(prices).every((p) => p === null)) return null;
  return { updatedAt: text(raw.updated), ...prices };
}

export function toTcgplayer(raw: RawPrices | null | undefined): TcgplayerPrices | null {
  if (!raw) return null;
  const variants = Object.entries(raw).flatMap(([variant, value]) => {
    if (typeof value !== 'object' || value === null) return [];
    const entry = value as RawPrices;
    const low = amount(entry.lowPrice);
    const market = amount(entry.marketPrice);
    return low === null && market === null ? [] : [{ variant, low, market }];
  });
  return variants.length > 0 ? { updatedAt: text(raw.updated), variants } : null;
}

@Injectable()
export class PricingService {
  constructor(
    private readonly redis: RedisService,
    private readonly tcgdex: TcgdexService,
    private readonly ebay: EbayClient,
  ) {}

  async getCardPrices(cardId: string, requested: PriceFilters = {}): Promise<CardPrices> {
    // Una carta italiana, giapponese o cinese è in quella lingua: su eBay
    // contano solo le inserzioni che lo dichiarano (lo stesso numero esiste
    // spesso anche in inglese).
    const editionLanguage = CARD_LANGUAGE_OF_CATALOG[parseCatalogId(cardId).lang];
    const filters: PriceFilters = editionLanguage
      ? { ...requested, language: editionLanguage }
      : requested;
    const { language = '', variant = '' } = filters;
    const cacheKey = `pricing:card:v2:${this.ebay.marketplace}:${cardId}:${language}:${variant}`;
    const cached = await this.redis.getJSON<CardPrices>(cacheKey);
    if (cached) return cached;

    const { card, identity } = await this.listingIdentity(cardId);
    const query = `${identity.name} ${collectorNumber(identity)}`;
    const listings = await this.ebay.searchActiveListings(searchQuery(query, filters));
    const active = listings ? summarizeListings(listings, identity, filters) : null;

    const prices: CardPrices = {
      cardId,
      cardmarket: toCardmarket(card.pricing?.cardmarket, filters.variant === 'reverse'),
      tcgplayer: toTcgplayer(card.pricing?.tcgplayer),
      ebay: {
        status: listings === null ? 'unavailable' : active ? 'ok' : 'empty',
        active,
        soldSearchUrl: this.soldSearchUrl(websiteQuery(query, filters)),
      },
    };

    await this.redis.setJSON(
      cacheKey,
      prices,
      listings === null ? DEGRADED_TTL_SECONDS : CACHE_TTL_SECONDS,
    );
    return prices;
  }

  /**
   * Come i venditori eBay scrivono la carta: nome (inglese per le edizioni
   * asiatiche, italiano per quella italiana), numero ed espansione, più la
   * lingua da richiedere nel titolo.
   */
  async listingIdentity(cardId: string): Promise<{
    card: TcgdexCard;
    identity: CardIdentity;
    editionLanguage: (typeof CARD_LANGUAGE_OF_CATALOG)[keyof typeof CARD_LANGUAGE_OF_CATALOG];
  }> {
    if (await this.tcgdex.isExcludedCard(cardId)) {
      throw new NotFoundException('Carta non trovata');
    }
    const { lang } = parseCatalogId(cardId);
    const editionLanguage = CARD_LANGUAGE_OF_CATALOG[lang];
    const card = await this.fetchCard(cardId);
    const identity: CardIdentity = {
      name: isInternationalLanguage(lang) ? card.name : await this.listingName(card),
      localId: card.localId,
      officialCount: card.set.cardCount?.official ?? null,
      setName: card.set.name,
    };
    return { card, identity, editionLanguage };
  }

  // I venditori elencano le carte giapponesi e cinesi con il nome inglese.
  private async listingName(card: TcgdexCard): Promise<string> {
    if (card.nameEn) return card.nameEn;
    const dexId = card.dexId?.[0];
    const species = dexId ? await this.tcgdex.getSpeciesEnglishName(dexId) : null;
    return listingNameForAsianCard(card.name, species);
  }

  private async fetchCard(cardId: string): Promise<TcgdexCard> {
    const supplement = await this.fromSupplement(cardId);
    if (supplement) return supplement;
    const res = await fetch(tcgdexCardUrl(cardId), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
    if (res?.status === 404) throw new NotFoundException('Carta non trovata');
    if (!res?.ok) throw new ServiceUnavailableException('Prezzi non disponibili al momento');
    return (await res.json()) as TcgdexCard;
  }

  // Le carte aggiunte dai supplementi (giapponese, cinesi) non sono su
  // TCGdex: nome, numero ed espansione vengono dal catalogo; restano solo i
  // prezzi eBay.
  private async fromSupplement(cardId: string): Promise<TcgdexCard | null> {
    const ref = parseCatalogId(cardId);
    const card = supplementCard(ref.lang, ref.id);
    if (!card) return null;
    // Delle espansioni nuove non si conosce il totale stampato sulle carte.
    const extendsTcgdex = supplementSet(ref.lang, card.setId)?.extendsTcgdex ?? false;
    const set = await this.tcgdex.getExpansionDetail(card.setId, ref.lang);
    const nameEn = card.nameEn ?? englishCardName(card.name, ref.lang);
    return {
      name: card.name,
      ...(nameEn && { nameEn }),
      localId: card.localId,
      set: {
        name: set.name,
        cardCount: extendsTcgdex ? { official: set.cardCount.official } : undefined,
      },
    };
  }

  private soldSearchUrl(query: string): string {
    const domain = EBAY_DOMAINS[this.ebay.marketplace] ?? EBAY_DOMAINS.EBAY_IT;
    const params = new URLSearchParams({
      _nkw: query,
      _sacat: EBAY_CARD_CATEGORY,
      LH_Sold: '1',
      LH_Complete: '1',
    });
    return `https://${domain}/sch/i.html?${params}`;
  }
}
