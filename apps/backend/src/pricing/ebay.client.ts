import { Injectable, Logger } from '@nestjs/common';
import type { EbayListing } from './pricing.types';

const API = 'https://api.ebay.com';
const SCOPE = 'https://api.ebay.com/oauth/api_scope';
// Categoria "carte singole" dei giochi di carte collezionabili.
export const EBAY_CARD_CATEGORY = '183454';
const SEARCH_LIMIT = 100;
const TIMEOUT_MS = 8000;

type SearchResponse = {
  itemSummaries?: {
    title: string;
    itemWebUrl: string;
    price?: { value: string; currency: string };
  }[];
};

// Browse API di eBay (inserzioni attive). Si leggono solo titolo, prezzo e
// link: nessun dato dei venditori viene letto o salvato.
@Injectable()
export class EbayClient {
  private readonly logger = new Logger(EbayClient.name);
  private token: { value: string; expiresAt: number } | null = null;

  get marketplace(): string {
    return process.env.EBAY_MARKETPLACE || 'EBAY_IT';
  }

  // Restituisce null se eBay non è configurato o non risponde.
  async searchActiveListings(query: string): Promise<EbayListing[] | null> {
    if (!process.env.EBAY_CLIENT_ID || !process.env.EBAY_CLIENT_SECRET) {
      return null;
    }
    try {
      const params = new URLSearchParams({
        q: query,
        category_ids: EBAY_CARD_CATEGORY,
        filter: 'buyingOptions:{FIXED_PRICE}',
        limit: String(SEARCH_LIMIT),
      });
      const res = await fetch(`${API}/buy/browse/v1/item_summary/search?${params}`, {
        headers: {
          Authorization: `Bearer ${await this.accessToken()}`,
          'X-EBAY-C-MARKETPLACE-ID': this.marketplace,
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        if (res.status === 401) this.token = null;
        throw new Error(`HTTP ${res.status}`);
      }
      const body = (await res.json()) as SearchResponse;
      return (body.itemSummaries ?? []).flatMap((item) =>
        item.price?.currency === 'EUR'
          ? [{ title: item.title, price: Number(item.price.value), url: item.itemWebUrl }]
          : [],
      );
    } catch (error) {
      this.logger.warn(`Ricerca eBay fallita: ${String(error)}`);
      return null;
    }
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) {
      return this.token.value;
    }
    const basic = Buffer.from(
      `${process.env.EBAY_CLIENT_ID}:${process.env.EBAY_CLIENT_SECRET}`,
    ).toString('base64');
    const res = await fetch(`${API}/identity/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${basic}`,
      },
      body: new URLSearchParams({ grant_type: 'client_credentials', scope: SCOPE }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`Token eBay rifiutato: HTTP ${res.status}`);
    }
    const body = (await res.json()) as { access_token: string; expires_in: number };
    // Un minuto di margine sulla scadenza.
    this.token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in - 60) * 1000 };
    return body.access_token;
  }
}
