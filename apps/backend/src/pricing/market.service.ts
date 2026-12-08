import { Injectable, Logger } from '@nestjs/common';
import { tcgdexCardUrl } from '../catalog/catalog-language';
import { RedisService } from '../redis/redis.service';
import { cardImageUrl } from '../catalog/card-images';

const CACHE_TTL_SECONDS = 60 * 60 * 24;
const TIMEOUT_MS = 8000;
const CONCURRENCY = 8;

export type MarketCard = {
  id: string;
  name: string;
  setName: string;
  localId: string;
  image: string | null;
  // Prezzi Cardmarket in EUR: tendenza della versione base e di quella foil.
  trend: number | null;
  trendFoil: number | null;
};

type RawCard = {
  name: string;
  localId: string;
  image?: string;
  set: { name: string };
  pricing?: { cardmarket?: Record<string, unknown> | null };
};

const amount = (value: unknown) => (typeof value === 'number' && value > 0 ? value : null);

export function toMarketCard(id: string, raw: RawCard): MarketCard {
  const prices = raw.pricing?.cardmarket ?? {};
  return {
    id,
    name: raw.name,
    setName: raw.set.name,
    localId: raw.localId,
    image: cardImageUrl(id, raw.image, 'low'),
    trend: amount(prices.trend) ?? amount(prices.avg30),
    trendFoil: amount(prices['trend-holo']) ?? amount(prices['avg30-holo']),
  };
}

// Dati essenziali di molte carte insieme, per valore e statistiche della
// collezione. Una chiamata TCGdex per carta, poi dalla cache per un giorno.
@Injectable()
export class MarketService {
  private readonly logger = new Logger(MarketService.name);

  constructor(private readonly redis: RedisService) {}

  async getCard(cardId: string): Promise<MarketCard | null> {
    const cacheKey = `pricing:market:v5:${cardId}`;
    const cached = await this.redis.getJSON<MarketCard>(cacheKey);
    if (cached) return cached;
    try {
      const res = await fetch(tcgdexCardUrl(cardId), {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const card = toMarketCard(cardId, (await res.json()) as RawCard);
      await this.redis.setJSON(cacheKey, card, CACHE_TTL_SECONDS);
      return card;
    } catch (error) {
      this.logger.warn(`Carta ${cardId} non disponibile: ${String(error)}`);
      return null;
    }
  }

  async getCards(cardIds: Iterable<string>): Promise<Map<string, MarketCard>> {
    const queue = [...new Set(cardIds)];
    const cards = new Map<string, MarketCard>();
    const worker = async () => {
      for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
        const card = await this.getCard(id);
        if (card) cards.set(id, card);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    return cards;
  }
}
