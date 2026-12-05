export type CardmarketPrices = {
  updatedAt: string | null;
  low: number | null;
  trend: number | null;
  avg7: number | null;
  avg30: number | null;
};

export type TcgplayerVariantPrices = {
  variant: string;
  low: number | null;
  market: number | null;
};

export type TcgplayerPrices = {
  updatedAt: string | null;
  variants: TcgplayerVariantPrices[];
};

export type EbayListing = {
  title: string;
  price: number;
  url: string;
};

export type EbayActivePrices = {
  count: number;
  median: number;
  low: number;
  high: number;
  listings: EbayListing[];
};

export type CardPrices = {
  cardId: string;
  cardmarket: CardmarketPrices | null;
  tcgplayer: TcgplayerPrices | null;
  // Inserzioni in vendita ora (non venduti). `status` distingue "nessuna
  // inserzione adatta" da "eBay non configurato o non raggiungibile".
  ebay: {
    status: 'ok' | 'empty' | 'unavailable';
    active: EbayActivePrices | null;
    soldSearchUrl: string;
  };
};
