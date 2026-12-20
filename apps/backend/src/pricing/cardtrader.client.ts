import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import {
  CARDTRADER_POKEMON_GAME,
  indexBlueprints,
  toListings,
  type BlueprintIndex,
  type CardtraderBlueprint,
  type CardtraderExpansion,
  type CardtraderListing,
  type CardtraderProduct,
} from './cardtrader';

const API = 'https://api.cardtrader.com/api/v2';
const TIMEOUT_MS = 15_000;
// Il marketplace accetta 10 richieste al secondo, tutta l'API 200 ogni 10
// secondi: le chiamate passano in coda, una ogni 120 ms.
const MIN_INTERVAL_MS = 120;

const EXPANSIONS_TTL = 60 * 60 * 24;
const BLUEPRINTS_TTL = 60 * 60 * 24 * 7;
// CardTrader aggiorna le inserzioni di una carta al massimo una volta al
// giorno (lo dice la sua documentazione): rileggerle più spesso non serve.
const PRODUCTS_TTL = 60 * 30;

/**
 * API v2 di CardTrader, in sola lettura: espansioni, blueprint (le carte del
 * catalogo CardTrader) e inserzioni in vendita. Il token è quello dell'app
 * creata dalle impostazioni del profilo (CARDTRADER_TOKEN).
 */
@Injectable()
export class CardtraderClient {
  private readonly logger = new Logger(CardtraderClient.name);
  private queue: Promise<unknown> = Promise.resolve();
  private lastCall = 0;

  constructor(private readonly redis: RedisService) {}

  get configured(): boolean {
    return Boolean(process.env.CARDTRADER_TOKEN);
  }

  async pokemonExpansions(): Promise<CardtraderExpansion[]> {
    return this.cached('cardtrader:expansions:v1', EXPANSIONS_TTL, async () => {
      const all = await this.get<CardtraderExpansion[]>('/expansions');
      return all.filter((expansion) => expansion.game_id === CARDTRADER_POKEMON_GAME);
    });
  }

  /** Indice id Cardmarket/TCGplayer → blueprint di un'espansione. */
  async blueprintIndex(expansionId: number): Promise<BlueprintIndex> {
    return this.cached(`cardtrader:blueprints:v1:${expansionId}`, BLUEPRINTS_TTL, async () =>
      indexBlueprints(
        await this.get<CardtraderBlueprint[]>(`/blueprints/export?expansion_id=${expansionId}`),
      ),
    );
  }

  /** Tutte le inserzioni confrontabili di un blueprint, dalla più economica. */
  async listings(blueprintId: number): Promise<CardtraderListing[]> {
    return this.cached(`cardtrader:listings:v1:${blueprintId}`, PRODUCTS_TTL, async () => {
      const body = await this.get<Record<string, CardtraderProduct[]>>(
        `/marketplace/products?blueprint_id=${blueprintId}`,
      );
      return toListings(body[String(blueprintId)] ?? []);
    });
  }

  private async cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
    const hit = await this.redis.getJSON<T>(key);
    if (hit) return hit;
    const value = await load();
    await this.redis.setJSON(key, value, ttl);
    return value;
  }

  private get<T>(path: string): Promise<T> {
    const run = async () => {
      const wait = this.lastCall + MIN_INTERVAL_MS - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      this.lastCall = Date.now();
      const res = await fetch(`${API}${path}`, {
        headers: { Authorization: `Bearer ${process.env.CARDTRADER_TOKEN}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        this.logger.warn(`CardTrader ${path.split('?')[0]}: HTTP ${res.status}`);
        throw new Error(`CardTrader HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    };
    const next = this.queue.then(run, run);
    // La coda va avanti anche se una chiamata fallisce.
    this.queue = next.catch(() => undefined);
    return next;
  }
}
