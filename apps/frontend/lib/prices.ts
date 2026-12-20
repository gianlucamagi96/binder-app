import { API_URL } from "@/lib/auth";

export type CardPrices = {
  cardId: string;
  cardmarket: {
    updatedAt: string | null;
    low: number | null;
    trend: number | null;
    avg7: number | null;
    avg30: number | null;
  } | null;
  tcgplayer: {
    updatedAt: string | null;
    variants: { variant: string; low: number | null; market: number | null }[];
  } | null;
  ebay: {
    status: "ok" | "empty" | "unavailable";
    active: {
      count: number;
      median: number;
      low: number;
      high: number;
      listings: { title: string; price: number; url: string }[];
    } | null;
    soldSearchUrl: string;
  };
};

export type PriceFilters = { language: string; variant: string };

export async function fetchCardPrices(
  cardId: string,
  { language, variant }: PriceFilters,
): Promise<CardPrices> {
  const params = new URLSearchParams();
  if (language) params.set("language", language);
  if (variant) params.set("variant", variant);
  const res = await fetch(`${API_URL}/catalog/cards/${encodeURIComponent(cardId)}/prices?${params}`);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? "Impossibile caricare i prezzi");
  }
  return res.json();
}

/** Condizioni CardTrader, dalla migliore alla peggiore. */
export const CARDTRADER_CONDITIONS = [
  { value: "Mint", short: "M" },
  { value: "Near Mint", short: "NM" },
  { value: "Slightly Played", short: "SP" },
  { value: "Moderately Played", short: "MP" },
  { value: "Played", short: "PL" },
  { value: "Heavily Played", short: "HP" },
  { value: "Poor", short: "PO" },
] as const;

export type CardtraderListing = {
  id: number;
  price: number;
  currency: string;
  condition: string;
  language: string | null;
  reverse: boolean;
  firstEdition: boolean;
  quantity: number;
  country: string | null;
  /** Spedibile con CardTrader Zero. */
  zero: boolean;
  professional: boolean;
};

export type CardtraderPrices = {
  status: "ok" | "empty" | "not_found" | "unavailable";
  url: string | null;
  expansion: string | null;
  total: number;
  listings: CardtraderListing[];
};

export async function fetchCardtraderPrices(
  cardId: string,
  { language, variant }: PriceFilters,
): Promise<CardtraderPrices> {
  const params = new URLSearchParams();
  if (language) params.set("language", language);
  if (variant) params.set("variant", variant);
  const res = await fetch(
    `${API_URL}/catalog/cards/${encodeURIComponent(cardId)}/prices/cardtrader?${params}`,
  );
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? "Impossibile caricare i prezzi CardTrader");
  }
  return res.json();
}

/** Posizione della condizione nella scala (le sconosciute in fondo). */
export function conditionRank(condition: string): number {
  const index = CARDTRADER_CONDITIONS.findIndex((c) => c.value === condition);
  return index === -1 ? CARDTRADER_CONDITIONS.length : index;
}
