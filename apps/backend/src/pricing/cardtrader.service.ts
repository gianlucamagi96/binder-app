import { HttpException, Injectable, Logger } from '@nestjs/common';
import { CARD_LANGUAGE_OF_CATALOG, parseCatalogId } from '../catalog/catalog-language';
import { RedisService } from '../redis/redis.service';
import type { PriceFilters } from './attribute-filter';
import {
  candidateExpansions,
  filterListings,
  findBlueprint,
  type CardtraderListing,
} from './cardtrader';
import { CardtraderClient } from './cardtrader.client';
import { PricingService } from './pricing.service';

const MATCH_TTL = 60 * 60 * 24 * 7;
// Una carta non trovata si riprova prima: CardTrader aggiunge set nuovi.
const NO_MATCH_TTL = 60 * 60 * 24;
// Abbastanza per scegliere la condizione nell'app senza un'altra chiamata.
const MAX_LISTINGS = 60;

export type CardtraderPrices = {
  /** not_found: la carta non è (o non è riconoscibile) su CardTrader. */
  status: 'ok' | 'empty' | 'not_found' | 'unavailable';
  /** Pagina della carta su CardTrader, con tutte le sue inserzioni. */
  url: string | null;
  expansion: string | null;
  /** Inserzioni dopo i filtri lingua e variante (prima del taglio). */
  total: number;
  listings: CardtraderListing[];
};

type Match = { blueprintId: number; expansion: string } | { blueprintId: null };

const empty = (status: CardtraderPrices['status']): CardtraderPrices => ({
  status,
  url: null,
  expansion: null,
  total: 0,
  listings: [],
});

const cardUrl = (blueprintId: number) => `https://www.cardtrader.com/cards/${blueprintId}`;

@Injectable()
export class CardtraderService {
  private readonly logger = new Logger(CardtraderService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly client: CardtraderClient,
    private readonly pricing: PricingService,
  ) {}

  async getPrices(cardId: string, requested: PriceFilters = {}): Promise<CardtraderPrices> {
    if (!this.client.configured) return empty('unavailable');
    // Come per eBay: una carta italiana, giapponese o cinese conta solo in
    // quella lingua.
    const ref = parseCatalogId(cardId);
    const editionLanguage = CARD_LANGUAGE_OF_CATALOG[ref.lang];
    const filters = editionLanguage ? { ...requested, language: editionLanguage } : requested;

    try {
      // Su CardTrader una carta è la stessa in ogni lingua occidentale: quella
      // italiana si abbina come la stessa carta inglese (stesso id TCGdex).
      const match = await this.blueprintFor(ref.lang === 'it' ? ref.id : cardId);
      if (match.blueprintId === null) return empty('not_found');
      const listings = filterListings(await this.client.listings(match.blueprintId), filters);
      return {
        status: listings.length > 0 ? 'ok' : 'empty',
        url: cardUrl(match.blueprintId),
        expansion: match.expansion,
        total: listings.length,
        listings: listings.slice(0, MAX_LISTINGS),
      };
    } catch (error) {
      // Carta inesistente o esclusa: stessa risposta dell'endpoint dei prezzi.
      if (error instanceof HttpException) throw error;
      this.logger.warn(`Prezzi CardTrader non disponibili per ${cardId}: ${String(error)}`);
      return empty('unavailable');
    }
  }

  /**
   * Il blueprint CardTrader della carta: tra le espansioni con un nome simile
   * al set, quello con lo stesso id Cardmarket (o TCGplayer) che TCGdex dà
   * alla carta. Niente abbinamenti a occhio: senza id in comune, non trovata.
   */
  private async blueprintFor(cardId: string): Promise<Match> {
    const key = `cardtrader:match:v1:${cardId}`;
    const cached = await this.redis.getJSON<Match>(key);
    if (cached) return cached;

    const { card } = await this.pricing.listingIdentity(cardId);
    const ids = externalIds(card.pricing);
    let match: Match = { blueprintId: null };
    if (ids.cardmarket !== null || ids.tcgplayer !== null) {
      const expansions = await this.client.pokemonExpansions();
      for (const expansion of candidateExpansions(card.set.name, expansions)) {
        const blueprintId = findBlueprint(await this.client.blueprintIndex(expansion.id), ids);
        if (blueprintId !== null) {
          match = { blueprintId, expansion: expansion.name };
          break;
        }
      }
    }
    await this.redis.setJSON(key, match, match.blueprintId === null ? NO_MATCH_TTL : MATCH_TTL);
    return match;
  }
}

type RawPricing = { cardmarket?: Record<string, unknown> | null; tcgplayer?: Record<string, unknown> | null };

/** Id del prodotto su Cardmarket e TCGplayer, come li riporta TCGdex. */
export function externalIds(pricing: RawPricing | undefined): {
  cardmarket: number | null;
  tcgplayer: number | null;
} {
  const cardmarket = pricing?.cardmarket?.idProduct;
  const tcgplayer = Object.values(pricing?.tcgplayer ?? {})
    .map((variant) =>
      typeof variant === 'object' && variant !== null
        ? (variant as Record<string, unknown>).productId
        : undefined,
    )
    .find((id): id is number => typeof id === 'number' && id > 0);
  return {
    cardmarket: typeof cardmarket === 'number' && cardmarket > 0 ? cardmarket : null,
    tcgplayer: tcgplayer ?? null,
  };
}
