import { API_URL } from "@/lib/auth";

/**
 * Lingua del catalogo. Gli id delle carte e delle espansioni italiane,
 * giapponesi e cinesi hanno un prefisso ("it:sv03.5-025", "ja:SV2a-025",
 * "zh-tw:S8b-001", "zh-cn:CSV10.5C-001"), quelli inglesi sono gli id TCGdex:
 * binder, wishlist e prezzi li accettano così come sono. L'italiano ha le
 * stesse espansioni dell'inglese; "zh-tw" è il cinese tradizionale (Taiwan e
 * Hong Kong), "zh-cn" il semplificato (Cina continentale).
 */
export const CATALOG_LANGUAGES = ["en", "it", "ja", "zh-tw", "zh-cn"] as const;
export type CatalogLanguage = (typeof CATALOG_LANGUAGES)[number];

type CatalogLanguageInfo = {
  /** Sigla nei selettori di lingua. */
  code: string;
  /** Etichetta breve sulle carte (assente per l'inglese). */
  badge: string | null;
  /** "giapponese", "italiana": per carte ed edizioni (femminile). */
  adjective: string;
  adjectivePlural: string;
  /** Nome della lingua: "il nome in italiano", "nome giapponese". */
  languageName: string;
  /** Nome della lingua nelle schede su smartphone. */
  tabLabel: string;
  /** Lingua della carta (attributo dello slot) preimpostata. */
  cardLanguage: "IT" | "JA" | "ZH" | null;
  /** Esempio di nome nella lingua del catalogo, per i suggerimenti di ricerca. */
  nativeExample: string | null;
  /** Esempio di nome inglese che trova le stesse carte. */
  englishExample: string;
};

export const CATALOG_LANGUAGE_INFO: Record<CatalogLanguage, CatalogLanguageInfo> = {
  en: {
    code: "EN",
    badge: null,
    adjective: "inglese",
    adjectivePlural: "inglesi",
    languageName: "inglese",
    tabLabel: "Inglese",
    cardLanguage: null,
    nativeExample: null,
    englishExample: "Pikachu, Iono",
  },
  it: {
    code: "IT",
    badge: "IT",
    adjective: "italiana",
    adjectivePlural: "italiane",
    languageName: "italiano",
    tabLabel: "Italiano",
    cardLanguage: "IT",
    nativeExample: "Ricerca Accademica",
    englishExample: "Professor's Research",
  },
  ja: {
    code: "JA",
    badge: "JP",
    adjective: "giapponese",
    adjectivePlural: "giapponesi",
    languageName: "giapponese",
    tabLabel: "Giapponese",
    cardLanguage: "JA",
    nativeExample: "ピカチュウ",
    englishExample: "Pikachu, Iono",
  },
  "zh-tw": {
    code: "TC",
    badge: "TC",
    adjective: "cinese tradizionale",
    adjectivePlural: "cinesi tradizionali",
    languageName: "cinese tradizionale",
    tabLabel: "Cinese T",
    cardLanguage: "ZH",
    nativeExample: "皮卡丘",
    englishExample: "Pikachu, Iono",
  },
  "zh-cn": {
    code: "SC",
    badge: "SC",
    adjective: "cinese semplificato",
    adjectivePlural: "cinesi semplificate",
    languageName: "cinese semplificato",
    tabLabel: "Cinese S",
    cardLanguage: "ZH",
    nativeExample: "皮卡丘",
    englishExample: "Pikachu, Iono",
  },
};

/** Opzioni per i selettori di lingua del catalogo (EN · IT · JA · TC · SC). */
export const CATALOG_LANGUAGE_OPTIONS = CATALOG_LANGUAGES.map((value) => ({
  value,
  label: CATALOG_LANGUAGE_INFO[value].code,
  title: `Carte ${CATALOG_LANGUAGE_INFO[value].adjectivePlural}`,
}));

export function isCatalogLanguage(value: unknown): value is CatalogLanguage {
  return (CATALOG_LANGUAGES as readonly unknown[]).includes(value);
}

export function parseCatalogLanguage(value: string | null | undefined): CatalogLanguage {
  return isCatalogLanguage(value) ? value : "en";
}

/**
 * Nome da mostrare: quello inglese, se una carta o un'espansione asiatica lo
 * ha (le italiane non ne hanno: si mostrano col nome italiano).
 */
export function displayName(item: { name: string; nameEn?: string }): string {
  return item.nameEn ?? item.name;
}

/** Attributo `lang` HTML per i nomi originali di ogni catalogo. */
export const CATALOG_HTML_LANG: Record<CatalogLanguage, string> = {
  en: "en",
  it: "it",
  ja: "ja",
  "zh-tw": "zh-Hant",
  "zh-cn": "zh-Hans",
};

/** Lingua di una carta o di un'espansione a partire dal suo id. */
export function catalogLanguageOf(appId: string): CatalogLanguage {
  const colon = appId.indexOf(":");
  return colon > 0 ? parseCatalogLanguage(appId.slice(0, colon)) : "en";
}

/** Id da salvare in un binder per un'espansione del catalogo nella lingua indicata. */
export function qualifyExpansionId(id: string, lang: CatalogLanguage) {
  return lang === "en" ? id : `${lang}:${id}`;
}

// L'inglese è il default del backend: non lo si invia, così gli URL restano quelli di sempre.
function setLanguage(search: URLSearchParams, lang: CatalogLanguage | undefined) {
  if (lang && lang !== "en") search.set("lang", lang);
}

/** Link al dettaglio di un'espansione nella lingua indicata. */
export function expansionHref(id: string, lang: CatalogLanguage = "en") {
  const path = `/catalogo/espansioni/${encodeURIComponent(id)}`;
  return lang === "en" ? path : `${path}?lang=${lang}`;
}

export type Expansion = {
  id: string;
  name: string;
  /** Nome inglese di carte ed espansioni giapponesi e cinesi, quando è noto. */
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

export type FeaturedCard = {
  id: string;
  name: string;
  /** Nome inglese di carte ed espansioni giapponesi e cinesi, quando è noto. */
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

export type CardSearchResult = {
  id: string;
  name: string;
  /** Nome inglese di carte ed espansioni giapponesi e cinesi, quando è noto. */
  nameEn?: string;
  image: string | null;
  set: { id: string; name: string; nameEn?: string } | null;
};

export type SetFacet = { id: string; name: string; nameEn?: string; count: number };

export type PaginatedCardSearch = {
  items: CardSearchResult[];
  page: number;
  hasMore: boolean;
  /** Risultati totali (assente se il backend ha usato la ricerca diretta di TCGdex). */
  total?: number;
  /** Nessuna corrispondenza esatta: i risultati tollerano errori di battitura. */
  approximate?: boolean;
  /** Espansioni presenti tra tutti i risultati, prima del filtro per espansione. */
  facets?: { sets: SetFacet[] };
};

export type CardSearchSort = "relevance" | "newest" | "oldest";

export type PaginatedExpansions = {
  items: Expansion[];
  nextCursor: string | null;
  total: number;
};

export type ExpansionDetail = Expansion & {
  cards: FeaturedCard[];
};

export async function fetchExpansions(params: {
  limit?: number;
  cursor?: string | null;
  q?: string;
  lang?: CatalogLanguage;
}): Promise<PaginatedExpansions> {
  const search = new URLSearchParams();
  if (params.limit) search.set("limit", String(params.limit));
  if (params.cursor) search.set("cursor", params.cursor);
  if (params.q?.trim()) search.set("q", params.q.trim());
  setLanguage(search, params.lang);

  const res = await fetch(`${API_URL}/catalog/expansions?${search}`);
  if (!res.ok) {
    throw new Error("Impossibile caricare le espansioni");
  }
  return res.json();
}

export async function fetchExpansionDetail(
  id: string,
  lang: CatalogLanguage = "en",
): Promise<ExpansionDetail> {
  const search = new URLSearchParams();
  setLanguage(search, lang);
  const query = search.size ? `?${search}` : "";
  const res = await fetch(`${API_URL}/catalog/expansions/${encodeURIComponent(id)}${query}`);
  if (!res.ok) {
    throw new Error("Espansione non trovata");
  }
  return res.json();
}

/** Dettaglio di una carta per id dell'app ("sv03.5-025", "ja:SV2a-025"): rarità, PS, tipi, espansione. */
export async function fetchCardDetail(id: string): Promise<FeaturedCard> {
  const res = await fetch(`${API_URL}/catalog/cards/${encodeURIComponent(id)}`);
  if (!res.ok) {
    throw new Error("Carta non trovata");
  }
  return res.json();
}

/**
 * Una carta arrivata da una ricerca ha solo nome, immagine ed espansione: il
 * dettaglio va completato perché sia uguale da qualunque parte lo si apra.
 */
export function needsCardDetail(card: FeaturedCard): boolean {
  return !card.set.id || (!card.rarity && card.hp === null && card.types.length === 0);
}

export type IdentifyCard = {
  id: string;
  name: string;
  image: string | null;
  localId: string;
  set: { id: string; name: string } | null;
  score: number;
  exactNumber: boolean;
};

export async function identifyCatalogCards(input: {
  name?: string;
  number?: string;
}): Promise<IdentifyCard[]> {
  const search = new URLSearchParams();
  if (input.name?.trim()) search.set("name", input.name.trim());
  if (input.number?.trim()) search.set("number", input.number.trim());
  const res = await fetch(`${API_URL}/catalog/cards/identify?${search}`);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.message;
    throw new Error(
      Array.isArray(message) ? message.join(", ") : (message ?? "Ricerca nel catalogo fallita"),
    );
  }
  return data.items ?? [];
}

export async function searchCatalogCards(
  q: string,
  options?: {
    limit?: number;
    page?: number;
    lang?: CatalogLanguage;
    sort?: CardSearchSort;
    /** Solo carte di queste espansioni (id come in `facets.sets`). */
    setIds?: string[];
  },
): Promise<PaginatedCardSearch> {
  const search = new URLSearchParams({
    q,
    limit: String(options?.limit ?? 24),
    page: String(options?.page ?? 1),
  });
  setLanguage(search, options?.lang);
  if (options?.sort && options.sort !== "relevance") search.set("sort", options.sort);
  if (options?.setIds?.length) search.set("set", options.setIds.join(","));
  // Dal BFF: con la sessione la ricerca usa anche i tag personali dell'utente.
  const res = await fetch(`/api/catalog/search?${search}`);
  if (!res.ok) {
    throw new Error("Ricerca fallita");
  }
  return res.json();
}

export function searchResultToFeaturedCard(result: CardSearchResult): FeaturedCard {
  return {
    id: result.id,
    name: result.name,
    nameEn: result.nameEn,
    image: result.image,
    rarity: "",
    hp: null,
    types: [],
    set: result.set ?? { id: "", name: "—" },
  };
}
