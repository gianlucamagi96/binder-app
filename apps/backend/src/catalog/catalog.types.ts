export type ExpansionDto = {
  id: string;
  name: string;
  /** Nome inglese, per carte ed espansioni giapponesi e cinesi quando è noto. */
  nameEn?: string;
  logo: string | null;
  releaseDate: string;
  cardCount: {
    total: number;
    official: number;
  };
  serie: {
    id: string;
    name: string;
  };
};

export type FeaturedCardDto = {
  id: string;
  name: string;
  /** Nome inglese, per carte ed espansioni giapponesi e cinesi quando è noto. */
  nameEn?: string;
  image: string | null;
  rarity: string;
  hp: number | null;
  types: string[];
  set: {
    id: string;
    name: string;
    nameEn?: string;
  };
};

export type CardSearchResultDto = {
  id: string;
  name: string;
  /** Nome inglese, per carte ed espansioni giapponesi e cinesi quando è noto. */
  nameEn?: string;
  image: string | null;
  set: {
    id: string;
    name: string;
    nameEn?: string;
  } | null;
};

export type PaginatedCardSearchDto = {
  items: CardSearchResultDto[];
  page: number;
  hasMore: boolean;
  /** Risultati totali, quando la ricerca usa l'indice del catalogo. */
  total?: number;
  /** Nessuna corrispondenza esatta: i risultati tollerano errori di battitura. */
  approximate?: boolean;
  /** Espansioni presenti tra i risultati, prima del filtro per espansione. */
  facets?: { sets: { id: string; name: string; nameEn?: string; count: number }[] };
};

export type IdentifyCardDto = {
  id: string;
  name: string;
  image: string | null;
  localId: string;
  set: {
    id: string;
    name: string;
    nameEn?: string;
  } | null;
  score: number;
  exactNumber: boolean;
};

export type IdentifyCardsDto = {
  items: IdentifyCardDto[];
};

export type ExpansionSummaryDto = {
  id: string;
  name: string;
  logo: string | null;
  cards: { id: string; localId: string; name: string }[];
};

export type ExpansionDetailDto = {
  id: string;
  name: string;
  /** Nome inglese, per carte ed espansioni giapponesi e cinesi quando è noto. */
  nameEn?: string;
  logo: string | null;
  releaseDate: string;
  cardCount: {
    total: number;
    official: number;
  };
  serie: {
    id: string;
    name: string;
  };
  cards: FeaturedCardDto[];
};

export type PaginatedExpansionsDto = {
  items: ExpansionDto[];
  nextCursor: string | null;
  total: number;
};
