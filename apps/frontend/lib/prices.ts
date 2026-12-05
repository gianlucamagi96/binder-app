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
