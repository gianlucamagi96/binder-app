import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import TCGdex, { Query } from '@tcgdex/sdk';
import { RedisService } from '../redis/redis.service';
import { cardImageUrl } from './card-images';
import {
  CardSearchResultDto,
  ExpansionDetailDto,
  ExpansionDto,
  ExpansionSummaryDto,
  FeaturedCardDto,
  IdentifyCardsDto,
  PaginatedCardSearchDto,
  PaginatedExpansionsDto,
} from './catalog.types';
import {
  localIdFromCardId,
  localIdQueryVariants,
  parseCollectorNumber,
  pickIdentifyResults,
  rankIdentifyCandidates,
} from './identify-cards';
import {
  EXCLUDED_SERIES,
  EXCLUDED_SET_IDS_FALLBACK,
  isCardInSets,
} from './excluded-cards';
import {
  buildCardIndex,
  type CardIndex,
  type CardSort,
  nameTokens,
  searchCardIndex,
} from './card-search';
import {
  baseSpeciesName,
  type CatalogLanguage,
  distinctDexIds,
  imagesFirst,
  isPromoSet,
  isCjkQuery,
  isInternationalLanguage,
  isTcgdexLanguage,
  languageCacheKey,
  parseCatalogId,
  qualifyCatalogId,
  type TcgdexLanguage,
} from './catalog-language';
import {
  englishSearchAlias,
  englishSetName,
  localizeCard,
  withEnglishName,
} from './english-names';
import {
  compareLocalIds,
  supplementCard,
  supplementSet,
  supplementSets,
  type SupplementCard,
  type SupplementSet,
} from './catalog-supplement';
import { setLogo, withLogo } from './set-logos';
import { cardTagKeys, describeTags, tagTerms, type CardTag } from './card-tags';
import { attributeTypes } from './card-attributes';
import { catalogRarity } from './card-rarity';

const CACHE_TTL_SECONDS = 60 * 60 * 12; // 12 ore: espansioni/carte cambiano raramente
const SEARCH_CACHE_TTL_SECONDS = 60 * 60; // 1 ora: utile per query ripetute (Ctrl+K)
const EXPANSIONS_PAGE_DEFAULT = 24;
const SET_DETAIL_CONCURRENCY = 8;
// Ricerca giapponese per nome inglese: quante carte inglesi leggere e quante
// specie (numeri di Pokédex) cercare al massimo.
const JA_NAME_LOOKUP_CARDS = 30;
const JA_NAME_LOOKUP_SPECIES = 5;
// L'indice di ricerca (tutte le carte di una lingua) resta in memoria 12 ore.
const CARD_INDEX_TTL_MS = CACHE_TTL_SECONDS * 1000;

// Espansione in cache con la sigla ufficiale ("OBF"), usata dalla ricerca, e
// il numero di carte che TCGdex ha davvero (può essere 0 anche se il totale
// dichiarato non lo è).
type CachedExpansion = ExpansionDto & { abbreviation?: string | null; listed?: number };

function toPublicExpansion({ abbreviation, listed, ...expansion }: CachedExpansion): ExpansionDto {
  void abbreviation;
  void listed;
  return expansion;
}

// Espansioni con le carte del supplemento della lingua: quelle TCGdex
// completate contano anche le carte aggiunte, quelle nuove si aggiungono
// all'elenco. Senza data di uscita conta la data per l'ordine del supplemento.
function withSupplementSets(expansions: CachedExpansion[], lang: CatalogLanguage): CachedExpansion[] {
  const known = new Set(expansions.map((expansion) => expansion.id));
  const sortDates = new Map<string, string>();
  const merged = expansions.map((expansion) => {
    const supplement = supplementSet(lang, expansion.id);
    if (!supplement?.extendsTcgdex) return expansion;
    const listed = (expansion.listed ?? 0) + supplement.cards.length;
    return {
      ...expansion,
      listed,
      cardCount: { ...expansion.cardCount, total: Math.max(expansion.cardCount.total, listed) },
    };
  });
  for (const supplement of supplementSets(lang)) {
    if (supplement.extendsTcgdex || known.has(supplement.id)) continue;
    const count = supplement.cards.length;
    sortDates.set(supplement.id, supplement.sortDate);
    merged.push({
      id: supplement.id,
      name: supplement.name,
      logo: null,
      releaseDate: supplement.releaseDate,
      cardCount: { total: count, official: supplement.official ?? count },
      serie: supplement.serie,
      abbreviation: null,
      listed: count,
    });
  }
  const sortDate = (expansion: CachedExpansion) =>
    expansion.releaseDate || sortDates.get(expansion.id) || '';
  return merged.sort((a, b) => sortDate(b).localeCompare(sortDate(a)));
}

function supplementCardDto(
  card: SupplementCard,
  set: { id: string; name: string },
  lang: CatalogLanguage,
): FeaturedCardDto {
  return {
    id: qualifyCatalogId(card.id, lang),
    name: card.name,
    ...(card.nameEn && { nameEn: card.nameEn }),
    image: card.image.high,
    rarity: card.rarity,
    hp: card.hp,
    types: card.types,
    set,
  };
}

const localIdOf = (appId: string) => appId.slice(appId.lastIndexOf('-') + 1);

/** Numero della carta nell'espansione, dall'id dell'app ("ja:SV7-094" → "094"). */
function localIdIn(appId: string, setId: string) {
  const id = parseCatalogId(appId).id;
  return id.startsWith(`${setId}-`) ? id.slice(setId.length + 1) : localIdOf(id);
}

/**
 * Carta di TCGdex con la rarità del catalogo: TCGdex a volte non la indica
 * (vedi card-rarity.ts) e il dettaglio di un'espansione non la carica affatto,
 * come i tipi, che allora vengono dagli attributi di TCGdex.
 */
function withCatalogAttributes(card: FeaturedCardDto, lang: CatalogLanguage): FeaturedCardDto {
  const setId = card.set.id;
  const localId = localIdIn(card.id, setId);
  const rarity = catalogRarity({ lang, setId, localId, rarity: card.rarity, tcgdexSet: true });
  const types = card.types.length ? card.types : attributeTypes(lang, setId, localId);
  return rarity === card.rarity && types === card.types ? card : { ...card, rarity, types };
}

const EXCLUDED_SERIES_SET = new Set(EXCLUDED_SERIES);

function normalizeSearchText(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

// TCGdex usa a volte la stringa "None" al posto di una rarità assente.
function displayRarity(rarity: string | undefined | null) {
  if (!rarity || rarity.trim().toLowerCase() === 'none') {
    return '';
  }
  return rarity;
}

// Il campo `rarity` di TCGdex è testo libero, non un enum ordinato: non esiste
// un "tier" ufficiale nei dati. Questa lista è un'euristica curata a mano,
// dalla rarità più ambita (in alto) alla più comune, costruita a partire dai
// valori realmente osservati via `tcgdex.rarity.list()`. Serve solo per
// scegliere quali carte mostrare come "in evidenza": non è una fonte di verità.
const RARITY_PRIORITY: string[] = [
  'Crown',
  'Mega Hyper Rare',
  'Hyper rare',
  'Special illustration rare',
  'Shiny Ultra Rare',
  'Secret Rare',
  'Illustration rare',
  'ACE SPEC Rare',
  'Ultra Rare',
  'Rare Holo VMAX',
  'Rare Holo VSTAR',
  'Shiny rare VMAX',
  'Rare Holo V',
  'Shiny rare V',
  'Double rare',
  'Radiant Rare',
  'Amazing Rare',
  'Rare PRIME',
  'Rare Holo LV.X',
  'LEGEND',
  'Full Art Trainer',
  'Black White Rare',
  'Pikachu Rare',
  'Three Star',
  'Two Star',
  'One Star',
  'Two Shiny',
  'One Shiny',
  'Shiny rare',
  'Holo Rare VMAX',
  'Holo Rare VSTAR',
  'Holo Rare V',
  'Holo Rare',
  'Rare Holo',
  'Four Diamond',
  'Rare',
];

/** Tipi delle carte Pokémon, con il nome che usa TCGdex in italiano. */
export const CARD_TYPES = [
  'Colorless',
  'Darkness',
  'Dragon',
  'Fairy',
  'Fighting',
  'Fire',
  'Grass',
  'Lightning',
  'Metal',
  'Psychic',
  'Water',
] as const;
export type CardType = (typeof CARD_TYPES)[number];

const ITALIAN_TYPES: Record<CardType, string> = {
  Colorless: 'Incolore',
  Darkness: 'Oscurità',
  Dragon: 'Drago',
  Fairy: 'Folletto',
  Fighting: 'Lotta',
  Fire: 'Fuoco',
  Grass: 'Erba',
  Lightning: 'Lampo',
  Metal: 'Metallo',
  Psychic: 'Psico',
  Water: 'Acqua',
};

@Injectable()
export class TcgdexService {
  private readonly logger = new Logger(TcgdexService.name);
  private readonly clients: Record<TcgdexLanguage, TCGdex> = {
    en: new TCGdex('en'),
    it: new TCGdex('it'),
    ja: new TCGdex('ja'),
    'zh-tw': new TCGdex('zh-tw'),
  };
  private readonly client = this.clients.en;
  private readonly cardIndexes = new Map<
    CatalogLanguage,
    { expiresAt: number; index: Promise<CardIndex> }
  >();

  constructor(private readonly redis: RedisService) {}

  async getRecentExpansions(limit: number): Promise<ExpansionDto[]> {
    const cacheKey = `catalog:expansions:recent:${limit}`;
    const cached = await this.redis.getJSON<ExpansionDto[]>(cacheKey);
    if (cached) {
      return cached.map((expansion) => withLogo(expansion, 'en'));
    }

    // Il resume restituito da set.list() non porta il campo `serie` (solo
    // il Set completo ce l'ha), quindi il filtro "no TCG Pocket" può essere
    // applicato solo dopo aver scaricato il dettaglio di ogni set. Peschiamo
    // più set del necessario e ci fermiamo non appena ne troviamo `limit`
    // validi, invece di scaricare il dettaglio di tutti gli over-fetched.
    const overFetchCount = Math.min(Math.max(limit * 6, 30), 100);
    const query = new Query()
      .sort('releaseDate', 'DESC')
      .paginate(1, overFetchCount);
    const resumes = await this.client.set.list(query);

    const expansions: ExpansionDto[] = [];
    for (const resume of resumes) {
      if (expansions.length >= limit) {
        break;
      }
      const set = await this.client.set.get(resume.id);
      if (!set || EXCLUDED_SERIES_SET.has(set.serie.id)) {
        continue;
      }
      expansions.push(this.toExpansionDto(set));
    }

    await this.redis.setJSON(cacheKey, expansions, CACHE_TTL_SECONDS);
    return expansions.map((expansion) => withLogo(expansion, 'en'));
  }

  // Lista paginata di tutte le espansioni cartacee. TCGdex espone solo
  // paginazione per page/itemsPerPage e i resume non includono serie né
  // releaseDate: costruiamo (e cachiamo a lungo) l'elenco completo filtrato,
  // poi paginiamo in-process con un cursor opaco = offset.
  async listExpansions(
    limit = EXPANSIONS_PAGE_DEFAULT,
    cursor?: string,
    q?: string,
    lang: CatalogLanguage = 'en',
  ): Promise<PaginatedExpansionsDto> {
    const all = (await this.getCatalogExpansions(lang)).map((expansion) =>
      withEnglishName(expansion, englishSetName(expansion.id, lang)),
    );
    const needle = q?.trim().toLowerCase();
    const filtered = needle
      ? all.filter(
          (expansion) =>
            expansion.name.toLowerCase().includes(needle) ||
            expansion.nameEn?.toLowerCase().includes(needle) ||
            expansion.serie.name.toLowerCase().includes(needle) ||
            expansion.id.toLowerCase() === needle ||
            expansion.abbreviation?.toLowerCase() === needle ||
            // "promo" trova le promo in ogni lingua (プロモカード, 特典卡).
            (needle.startsWith('promo') && isPromoSet(expansion.name)),
        )
      : all;

    const offset = this.decodeCursor(cursor);
    const items = filtered
      .slice(offset, offset + limit)
      .map((expansion) => withLogo(toPublicExpansion(expansion), lang));
    const nextOffset = offset + items.length;
    const nextCursor =
      nextOffset < filtered.length ? this.encodeCursor(nextOffset) : null;

    return { items, nextCursor, total: filtered.length };
  }

  async getExpansionDetail(
    setId: string,
    lang: CatalogLanguage = 'en',
  ): Promise<ExpansionDetailDto> {
    const supplement = supplementSet(lang, setId);
    if (supplement && !supplement.extendsTcgdex) {
      return this.localizeExpansionDetail(this.supplementExpansionDetail(supplement, lang), lang);
    }
    if (!isTcgdexLanguage(lang)) throw new NotFoundException('Espansione non trovata');
    const cacheKey = languageCacheKey(`catalog:expansion:detail:v8:${setId}`, lang);
    const cached = await this.redis.getJSON<ExpansionDetailDto>(cacheKey);
    if (cached) {
      return this.localizeExpansionDetail(
        this.withSupplementCards(this.withCardAttributes(cached, lang), supplement, lang),
        lang,
      );
    }

    const set = await this.clients[lang].set.get(setId);
    if (!set || EXCLUDED_SERIES_SET.has(set.serie.id)) {
      throw new NotFoundException('Espansione non trovata');
    }

    // Una sola chiamata set.get: le carte arrivano come resume (id/name/image).
    // Costruiamo FeaturedCardDto senza N card.get — rarity/hp/types restano
    // vuoti sul dettaglio catalogo; il Card UI li mostra solo se presenti.
    const dto: ExpansionDetailDto = {
      ...this.toExpansionDto(set),
      cards: set.cards.map((card) => ({
        id: qualifyCatalogId(card.id, lang),
        name: card.name,
        image: cardImageUrl(qualifyCatalogId(card.id, lang), card.image, 'high'),
        rarity: '',
        hp: null,
        types: [],
        set: { id: set.id, name: set.name },
      })),
    };

    await this.redis.setJSON(cacheKey, dto, CACHE_TTL_SECONDS);
    return this.localizeExpansionDetail(
      this.withSupplementCards(this.withCardAttributes(dto, lang), supplement, lang),
      lang,
    );
  }

  // Rarità e tipi delle carte di TCGdex (dopo la cache: dipendono dai dati del codice).
  private withCardAttributes(dto: ExpansionDetailDto, lang: CatalogLanguage): ExpansionDetailDto {
    return { ...dto, cards: dto.cards.map((card) => withCatalogAttributes(card, lang)) };
  }

  // Espansione TCGdex con le carte del supplemento che le mancano (dopo la
  // cache: il supplemento cambia con il codice, non con TCGdex).
  private withSupplementCards(
    dto: ExpansionDetailDto,
    supplement: SupplementSet | undefined,
    lang: CatalogLanguage,
  ): ExpansionDetailDto {
    if (!supplement?.extendsTcgdex) return dto;
    const set = { id: dto.id, name: dto.name };
    const added = supplement.cards.map((card) => supplementCardDto(card, set, lang));
    const cards = [...dto.cards, ...added].sort(
      (a, b) => compareLocalIds(localIdOf(a.id), localIdOf(b.id)),
    );
    return {
      ...dto,
      cardCount: { ...dto.cardCount, total: Math.max(dto.cardCount.total, cards.length) },
      cards,
    };
  }

  // Espansione che c'è solo nel supplemento.
  private supplementExpansionDetail(supplement: SupplementSet, lang: CatalogLanguage): ExpansionDetailDto {
    const set = { id: supplement.id, name: supplement.name };
    return {
      id: supplement.id,
      name: supplement.name,
      logo: null,
      releaseDate: supplement.releaseDate,
      cardCount: { total: supplement.cards.length, official: supplement.official ?? supplement.cards.length },
      serie: supplement.serie,
      cards: supplement.cards.map((card) => supplementCardDto(card, set, lang)),
    };
  }

  // Nomi inglesi aggiunti dopo la cache: si aggiornano con il dizionario.
  private localizeExpansionDetail(
    dto: ExpansionDetailDto,
    lang: CatalogLanguage,
  ): ExpansionDetailDto {
    if (lang === 'en') return withLogo(dto, lang);
    return {
      ...withEnglishName(withLogo(dto, lang), englishSetName(dto.id, lang)),
      cards: dto.cards.map((card) => localizeCard(card, lang)),
    };
  }

  async searchIllustrators(query: string, limit: number): Promise<string[]> {
    const names = await this.getIllustratorsCached();
    const needle = query.trim().toLowerCase();
    return names.filter((name) => name.toLowerCase().includes(needle)).slice(0, limit);
  }

  async getIllustratorCards(name: string): Promise<string[] | null> {
    const cacheKey = `catalog:illustrator:v2:${name.toLowerCase()}`;
    const cached = await this.redis.getJSON<string[] | null>(cacheKey);
    if (cached) {
      return cached;
    }

    const illustrator = await this.client.illustrator.get(name);
    if (!illustrator) {
      return null;
    }

    const cardIds = (await this.withoutExcludedCards(illustrator.cards)).map((card) => card.id);
    if (cardIds.length === 0) {
      return null;
    }
    await this.redis.setJSON(cacheKey, cardIds, CACHE_TTL_SECONDS);
    return cardIds;
  }

  private async getIllustratorsCached(): Promise<string[]> {
    const cacheKey = 'catalog:illustrators';
    const cached = await this.redis.getJSON<string[]>(cacheKey);
    if (cached) {
      return cached;
    }

    const names = ((await this.client.illustrator.list()) ?? [])
      .map((name) => String(name))
      .sort((a, b) => a.localeCompare(b, 'en'));
    await this.redis.setJSON(cacheKey, names, CACHE_TTL_SECONDS);
    return names;
  }

  // Id dei set esclusi (Pokémon TCG Pocket), letti da TCGdex e cachati: i
  // nuovi set Pocket vengono esclusi senza toccare il codice.
  async getExcludedSetIds(): Promise<string[]> {
    const cacheKey = 'catalog:excluded-set-ids:v1';
    const cached = await this.redis.getJSON<string[]>(cacheKey);
    if (cached) {
      return cached;
    }

    try {
      const series = await Promise.all(EXCLUDED_SERIES.map((id) => this.client.serie.get(id)));
      const ids = series.flatMap((serie) => serie?.sets.map((set) => set.id) ?? []);
      if (ids.length > 0) {
        await this.redis.setJSON(cacheKey, ids, CACHE_TTL_SECONDS);
        return ids;
      }
    } catch (error) {
      this.logger.warn(`Elenco set Pocket non disponibile da TCGdex: ${String(error)}`);
    }
    return EXCLUDED_SET_IDS_FALLBACK;
  }

  async isExcludedCard(cardId: string): Promise<boolean> {
    const ref = parseCatalogId(cardId);
    if (!isInternationalLanguage(ref.lang)) return false;
    return isCardInSets(ref.id, await this.getExcludedSetIds());
  }

  private async withoutExcludedCards<T extends { id: string }>(cards: T[]): Promise<T[]> {
    const excludedSetIds = await this.getExcludedSetIds();
    return cards.filter((card) => !isCardInSets(card.id, excludedSetIds));
  }

  // Dettaglio di una singola carta, cacheato per id: usato sia per arricchire
  // gli slot dei binder sia (potenzialmente) altrove. Una sola chiamata
  // TCGdex per carta, poi sempre dalla cache per 12 ore. Accetta gli id
  // dell'app: "sv03.5-025" in inglese, "ja:SV2a-025" in giapponese,
  // "zh-tw:S8b-001" in cinese.
  async getCardDetail(appId: string): Promise<FeaturedCardDto | null> {
    const ref = parseCatalogId(appId);
    const added = supplementCard(ref.lang, ref.id);
    if (added) {
      const set = supplementSet(ref.lang, added.setId);
      return localizeCard(
        supplementCardDto(added, { id: added.setId, name: set?.name ?? added.setId }, ref.lang),
        ref.lang,
      );
    }
    if (!isTcgdexLanguage(ref.lang)) return null;
    const cacheKey = `catalog:card:v8:${appId}`;
    const cached = await this.redis.getJSON<FeaturedCardDto>(cacheKey);
    if (cached) {
      return localizeCard(withCatalogAttributes(cached, ref.lang), ref.lang);
    }

    const card = await this.clients[ref.lang].card.get(ref.id);
    if (!card) {
      return null;
    }

    const dto: FeaturedCardDto = {
      id: qualifyCatalogId(card.id, ref.lang),
      name: card.name,
      image: cardImageUrl(appId, card.image, 'high'),
      rarity: card.rarity,
      hp: card.hp ?? null,
      types: card.types ?? [],
      set: { id: card.set.id, name: card.set.name },
    };

    await this.redis.setJSON(cacheKey, dto, CACHE_TTL_SECONDS);
    return localizeCard(withCatalogAttributes(dto, ref.lang), ref.lang);
  }

  // Riepilogo di un'espansione con l'elenco carte (id/localId/name), usato
  // per generare il checklist di un binder EXPANSION: una sola chiamata
  // TCGdex per l'intera espansione (set.get già include tutte le carte),
  // altrimenti bisognerebbe interrogare TCGdex una volta per carta.
  // Accetta gli id dell'app: "sv03.5" in inglese, "ja:SV2a" in giapponese;
  // le carte tornano con id dell'app nella stessa lingua.
  async getExpansionSummary(expansionId: string): Promise<ExpansionSummaryDto | null> {
    const ref = parseCatalogId(expansionId);
    if (isInternationalLanguage(ref.lang) && (await this.getExcludedSetIds()).includes(ref.id)) {
      return null;
    }
    const supplement = supplementSet(ref.lang, ref.id);
    if (supplement && !supplement.extendsTcgdex) {
      return this.withSupplementSummary(
        { id: expansionId, name: supplement.name, logo: null, cards: [] },
        { ...supplement, extendsTcgdex: true },
        ref.lang,
      );
    }
    if (!isTcgdexLanguage(ref.lang)) return null;
    const cacheKey = `catalog:set:${expansionId}`;
    const cached = await this.redis.getJSON<ExpansionSummaryDto>(cacheKey);
    if (cached) {
      return this.withSupplementSummary(cached, supplement, ref.lang);
    }

    const set = await this.clients[ref.lang].set.get(ref.id);
    if (!set || EXCLUDED_SERIES_SET.has(set.serie.id)) {
      return null;
    }

    const dto: ExpansionSummaryDto = {
      id: qualifyCatalogId(set.id, ref.lang),
      name: set.name,
      logo: set.logo ? `${set.logo}.png` : null,
      cards: set.cards.map((card) => ({
        id: qualifyCatalogId(card.id, ref.lang),
        localId: card.localId,
        name: card.name,
      })),
    };

    await this.redis.setJSON(cacheKey, dto, CACHE_TTL_SECONDS);
    return this.withSupplementSummary(dto, supplement, ref.lang);
  }

  private withSupplementSummary(
    dto: ExpansionSummaryDto,
    supplement: SupplementSet | undefined,
    lang: CatalogLanguage,
  ): ExpansionSummaryDto {
    const withSetLogo = { ...dto, logo: dto.logo ?? setLogo(lang, parseCatalogId(dto.id).id) };
    if (!supplement?.extendsTcgdex) return withSetLogo;
    const added = supplement.cards.map((card) => ({
      id: qualifyCatalogId(card.id, lang),
      localId: card.localId,
      name: card.name,
    }));
    return {
      ...withSetLogo,
      cards: [...dto.cards, ...added].sort((a, b) => compareLocalIds(a.localId, b.localId)),
    };
  }

  /**
   * Tag automatici di una carta (id dell'app), dall'indice di ricerca: gli
   * stessi con cui la si trova dalla barra di ricerca. null se la carta non
   * è nel catalogo.
   */
  async getCardTags(appId: string): Promise<CardTag[] | null> {
    const ref = parseCatalogId(appId);
    const index = await this.getCardIndex(ref.lang);
    const card = index.cards.find((candidate) => candidate.id === appId);
    return card ? describeTags(card.tags) : null;
  }

  // Ricerca sull'indice in memoria di tutto il catalogo: nome, espansione e
  // numero insieme, errori di battitura tollerati, ordine per pertinenza.
  // Se l'indice non si può costruire (TCGdex irraggiungibile) si ripiega
  // sulla ricerca diretta per nome di TCGdex.
  async searchCards(
    query: string,
    limit: number,
    page = 1,
    lang: CatalogLanguage = 'en',
    options: { sort?: CardSort; setIds?: string[]; personal?: Map<string, Set<string>> } = {},
  ): Promise<PaginatedCardSearchDto> {
    const normalized = normalizeSearchText(query);
    try {
      const index = await this.getCardIndex(lang);
      // Il cinese semplificato ha già il nome inglese di ogni carta nell'indice,
      // l'italiano quello della stessa carta inglese.
      const preMatched =
        !isInternationalLanguage(lang) && isTcgdexLanguage(lang) && !isCjkQuery(normalized)
          ? await this.speciesMatches(index, normalized, lang)
          : undefined;
      const result = searchCardIndex(index, normalized, { ...options, preMatched });
      const offset = (page - 1) * limit;
      return this.localizeSearch(
        {
          items: result.hits.slice(offset, offset + limit).map((card) => ({
            id: card.id,
            name: card.name,
            image: card.image,
            set: { id: card.set.id, name: card.set.name },
          })),
          page,
          hasMore: offset + limit < result.hits.length,
          total: result.hits.length,
          approximate: result.approximate,
          facets: { sets: result.facets },
        },
        lang,
      );
    } catch (error) {
      this.logger.warn(`Indice carte "${lang}" non disponibile, ricerca diretta: ${String(error)}`);
    }
    return this.localizeSearch(await this.searchCardsDirect(normalized, limit, page, lang), lang);
  }

  /**
   * Ricerca con i filtri di TCGdex (tipo, rarità, espansione), solo per i
   * cataloghi inglese e italiano: l'indice locale conosce solo nomi e numeri.
   * Il tipo si indica in inglese ("Fire") e si traduce per il catalogo
   * italiano; la rarità si confronta per parte del nome, nella lingua del
   * catalogo ("illustration rare", "rara illustrazione").
   */
  async searchCardsByAttributes(
    filters: { name?: string; setId?: string; type?: CardType; rarity?: string },
    limit: number,
    page = 1,
    lang: CatalogLanguage = 'en',
  ): Promise<PaginatedCardSearchDto> {
    if (!isInternationalLanguage(lang)) {
      throw new BadRequestException(
        'I filtri per tipo e rarità sono disponibili solo per il catalogo inglese e italiano',
      );
    }
    const query = new Query();
    const name = filters.name?.trim();
    const setId = filters.setId ? parseCatalogId(filters.setId).id : undefined;
    const type = filters.type && (lang === 'it' ? ITALIAN_TYPES[filters.type] : filters.type);
    const rarity = filters.rarity?.trim();
    if (name) query.like('name', name);
    if (setId) query.equal('set.id', setId);
    if (type) query.equal('types', type);
    if (rarity) query.like('rarity', rarity);
    query.paginate(page, limit);
    const key = [name, setId, type, rarity].map((part) => normalizeSearchText(part ?? '')).join('|');
    return this.localizeSearch(
      await this.runCardSearch(
        languageCacheKey(`catalog:cards:filter:v1:${key}:${page}:${limit}`, lang),
        query,
        page,
        limit,
        lang,
      ),
      lang,
    );
  }

  private localizeSearch(dto: PaginatedCardSearchDto, lang: CatalogLanguage): PaginatedCardSearchDto {
    if (lang === 'en') return dto;
    return {
      ...dto,
      items: dto.items.map((card) => localizeCard(card, lang)),
      ...(dto.facets && {
        facets: {
          sets: dto.facets.sets.map((set) => withEnglishName(set, englishSetName(set.id, lang))),
        },
      }),
    };
  }

  // Carte giapponesi o cinesi delle specie il cui nome inglese è nella query:
  // le parole del nome valgono come trovate per quelle carte.
  private async speciesMatches(index: CardIndex, normalized: string, lang: TcgdexLanguage) {
    const tokens = nameTokens(index, normalized);
    if (tokens.length === 0) return undefined;
    const cards = await this.getLocalizedCardsBySpeciesName(tokens.join(' '), lang);
    return cards.length > 0 ? { ids: new Set(cards.map((card) => card.id)), tokens } : undefined;
  }

  private getCardIndex(lang: CatalogLanguage): Promise<CardIndex> {
    const now = Date.now();
    const entry = this.cardIndexes.get(lang);
    if (entry && entry.expiresAt > now) {
      return entry.index;
    }
    const index = this.buildCardIndexFor(lang);
    this.cardIndexes.set(lang, { expiresAt: now + CARD_INDEX_TTL_MS, index });
    // Un errore non resta in memoria: la prossima ricerca riprova.
    index.catch(() => {
      if (this.cardIndexes.get(lang)?.index === index) this.cardIndexes.delete(lang);
    });
    return index;
  }

  // Una chiamata TCGdex per l'elenco completo delle carte (~2 MB in inglese)
  // più le espansioni già in cache.
  private async buildCardIndexFor(lang: CatalogLanguage): Promise<CardIndex> {
    const started = Date.now();
    const [cards, expansions, excludedSetIds, english] = await Promise.all([
      isTcgdexLanguage(lang) ? this.clients[lang].card.list() : Promise.resolve([]),
      this.getCatalogExpansions(lang),
      isInternationalLanguage(lang) ? this.getExcludedSetIds() : Promise.resolve([]),
      lang === 'it' ? this.getCardIndex('en') : Promise.resolve(null),
    ]);
    // Le carte italiane si trovano anche con il nome inglese della stessa carta
    // (stesso id), le espansioni con quello dell'espansione inglese.
    const englishNames = new Map(english?.cards.map((card) => [card.id, card.name]));
    const englishAlias = (id: string, name: string) => {
      const alias = englishNames.get(id);
      return alias && alias !== name ? alias : null;
    };
    const setAlias = (id: string, name: string) => {
      const alias = english?.sets.get(id)?.set.name;
      return alias && alias !== name ? alias : null;
    };
    // Il nome inglese serve anche ai tag (forme regionali, allenatori, specie).
    const englishName = (id: string, name: string) =>
      lang === 'en' ? name : lang === 'it' ? (englishNames.get(id) ?? null) : (englishSearchAlias(name, lang) ?? null);
    const index = buildCardIndex(
      cards.map((card) => ({
        id: card.id,
        localId: card.localId,
        name: card.name,
        image: card.image ?? null,
        // Le carte giapponesi e cinesi si trovano anche con il nome inglese.
        alias:
          lang === 'it'
            ? englishAlias(card.id, card.name)
            : (englishSearchAlias(card.name, lang) ?? null),
        tags: cardTagKeys({
          lang,
          id: card.id,
          localId: card.localId,
          englishName: englishName(card.id, card.name),
        }),
      })).concat(
        supplementSets(lang).flatMap((set) =>
          set.cards.map((card) => ({
            id: card.id,
            localId: card.localId,
            name: card.name,
            image: null,
            imageUrl: card.image.low,
            alias: card.nameEn ?? englishSearchAlias(card.name, lang) ?? null,
            tags: cardTagKeys({
              lang,
              id: card.id,
              localId: card.localId,
              englishName: card.nameEn ?? englishName(card.id, card.name),
              rarity: card.rarity,
              types: card.types,
              hp: card.hp,
            }),
          })),
        ),
      ),
      expansions.map((expansion) => ({
        id: expansion.id,
        name: expansion.name,
        alias:
          lang === 'it'
            ? setAlias(expansion.id, expansion.name)
            : (englishSetName(expansion.id, lang) ?? null),
        releaseDate: expansion.releaseDate ?? '',
        official: expansion.cardCount.official || null,
        abbreviation: expansion.abbreviation ?? null,
      })),
      new Set(excludedSetIds),
      (id) => qualifyCatalogId(id, lang),
      tagTerms,
    );
    this.logger.log(
      `Indice carte "${lang}": ${index.cards.length} carte in ${Date.now() - started} ms`,
    );
    return index;
  }

  // Ricerca diretta per nome su TCGdex (`like`), senza indice.
  private async searchCardsDirect(
    normalized: string,
    limit: number,
    page: number,
    lang: CatalogLanguage,
  ): Promise<PaginatedCardSearchDto> {
    if (!isTcgdexLanguage(lang)) return { items: [], page, hasMore: false };
    if (!isInternationalLanguage(lang)) {
      return this.searchLocalizedCards(normalized, limit, page, lang);
    }
    return this.runCardSearch(
      languageCacheKey(`catalog:cards:search:v5:${normalized}:${page}:${limit}`, lang),
      new Query().like('name', normalized).paginate(page, limit),
      page,
      limit,
      lang,
    );
  }

  // Carte giapponesi o cinesi. TCGdex in queste lingue conosce solo i nomi
  // originali: una query in kana/kanji/hanzi cerca direttamente per nome; una
  // in alfabeto latino passa dal nome inglese al numero di Pokédex e cerca
  // quella specie nel catalogo (non trova quindi Allenatori ed Energie).
  private async searchLocalizedCards(
    normalized: string,
    limit: number,
    page: number,
    lang: TcgdexLanguage,
  ): Promise<PaginatedCardSearchDto> {
    const cacheKey = `catalog:cards:search:${lang}:v8:${normalized}:${page}:${limit}`;
    if (isCjkQuery(normalized)) {
      return this.runCardSearch(
        cacheKey,
        new Query().like('name', normalized).paginate(page, limit),
        page,
        limit,
        lang,
      );
    }

    const cached = await this.redis.getJSON<PaginatedCardSearchDto>(cacheKey);
    if (cached) {
      return cached;
    }

    const all = await this.getLocalizedCardsBySpeciesName(normalized, lang);
    const offset = (page - 1) * limit;
    const items = await Promise.all(
      all.slice(offset, offset + limit).map(async (card) => {
        const detail = await this.getCardDetail(card.id);
        return {
          id: card.id,
          name: card.name,
          image: card.image ?? detail?.image ?? null,
          set: detail?.set ?? null,
        } satisfies CardSearchResultDto;
      }),
    );

    const dto: PaginatedCardSearchDto = {
      items,
      page,
      hasMore: offset + limit < all.length,
    };
    await this.redis.setJSON(cacheKey, dto, SEARCH_CACHE_TTL_SECONDS);
    return dto;
  }

  // Tutte le carte giapponesi o cinesi delle specie il cui nome inglese
  // contiene la query, con quelle illustrate in testa. Cachato per query,
  // non per pagina.
  private async getLocalizedCardsBySpeciesName(
    normalized: string,
    lang: TcgdexLanguage,
  ): Promise<{ id: string; name: string; image: string | null }[]> {
    const cacheKey = `catalog:cards:search:${lang}:species:v7:${normalized}`;
    const cached =
      await this.redis.getJSON<{ id: string; name: string; image: string | null }[]>(cacheKey);
    if (cached) {
      return cached;
    }

    // Una carta inglese per nome distinto basta a leggere il numero di Pokédex.
    const englishCards = await this.clients.en.card.list(
      new Query().like('name', normalized).paginate(1, JA_NAME_LOOKUP_CARDS),
    );
    const byName = new Map<string, string>();
    for (const card of englishCards) {
      if (byName.size >= JA_NAME_LOOKUP_SPECIES) break;
      if (!byName.has(card.name)) byName.set(card.name, card.id);
    }
    const details = await Promise.all(
      [...byName.values()].map((id) =>
        this.clients.en.card.get(id).catch((error) => {
          this.logger.warn(`Dettaglio carta ${id} fallito: ${error}`);
          return null;
        }),
      ),
    );
    const dexIds = distinctDexIds(
      details.map((card) => card?.dexId),
      JA_NAME_LOOKUP_SPECIES,
    );

    const seen = new Set<string>();
    const cards: { id: string; name: string; image: string | null }[] = [];
    for (const dexId of dexIds) {
      const matches = await this.clients[lang].card
        .list(new Query().equal('dexId', String(dexId)))
        .catch((error) => {
          this.logger.warn(`Carte "${lang}" della specie ${dexId} non disponibili: ${error}`);
          return [];
        });
      // I cataloghi giapponese e cinese non hanno la serie Pocket: niente filtro.
      for (const card of matches) {
        if (seen.has(card.id)) continue;
        seen.add(card.id);
        cards.push({
          id: qualifyCatalogId(card.id, lang),
          name: card.name,
          image: cardImageUrl(qualifyCatalogId(card.id, lang), card.image, 'low'),
        });
      }
    }

    const sorted = imagesFirst(cards);
    await this.redis.setJSON(cacheKey, sorted, SEARCH_CACHE_TTL_SECONDS);
    return sorted;
  }

  // Nome inglese di base di una specie (numero di Pokédex), per cercare le
  // carte giapponesi dove i venditori le elencano in inglese.
  async getSpeciesEnglishName(dexId: number): Promise<string | null> {
    const cacheKey = `catalog:species-name:v1:${dexId}`;
    const cached = await this.redis.getJSON<{ name: string | null }>(cacheKey);
    if (cached) {
      return cached.name;
    }
    const cards = await this.clients.en.card
      .list(new Query().equal('dexId', String(dexId)).paginate(1, 40))
      .catch((error) => {
        this.logger.warn(`Nome della specie ${dexId} non disponibile: ${error}`);
        return null;
      });
    if (!cards) {
      return null;
    }
    const name = baseSpeciesName(cards.map((card) => card.name));
    await this.redis.setJSON(cacheKey, { name }, CACHE_TTL_SECONDS);
    return name;
  }

  // Ricerca chat: nome, illustratore e nome espansione, solo i campi compilati.
  async searchCardsByFields(
    fields: { name?: string; artist?: string; expansion?: string },
    limit: number,
    page = 1,
  ): Promise<PaginatedCardSearchDto> {
    const name = normalizeSearchText(fields.name ?? '');
    const artist = normalizeSearchText(fields.artist ?? '');
    const expansion = normalizeSearchText(fields.expansion ?? '');
    if (!name && !artist && !expansion) {
      return { items: [], page, hasMore: false };
    }

    let searchQuery = new Query();
    if (name) searchQuery = searchQuery.like('name', name);
    if (artist) searchQuery = searchQuery.like('illustrator', artist);
    if (expansion) searchQuery = searchQuery.like('set.name', expansion);

    return this.runCardSearch(
      `catalog:cards:search:v2:fields:${name}|${artist}|${expansion}:${page}:${limit}`,
      searchQuery.paginate(page, limit),
      page,
      limit,
    );
  }

  // Nome OCR + numero di collezione. Il numero, se torna, vince: stessa carta
  // ristampata con lo stesso numero resta in shortlist e la sceglie l'utente.
  async identifyCards(name: string, collectorNumber: string): Promise<IdentifyCardsDto> {
    const normalizedName = normalizeSearchText(name);
    const number = collectorNumber.trim();
    const parsedNumber = parseCollectorNumber(number);
    if (normalizedName.length < 2 && !parsedNumber) {
      throw new BadRequestException(
        'Servono il nome (almeno 2 lettere) o il numero di collezione',
      );
    }

    const cacheKey = `catalog:cards:identify:v2:${normalizedName}|${number.toLowerCase()}`;
    const cached = await this.redis.getJSON<IdentifyCardsDto>(cacheKey);
    if (cached) {
      return cached;
    }

    type ListedCard = {
      id: string;
      name: string;
      localId?: string;
      image?: string;
      getImageURL?: (quality: 'low' | 'high', extension: 'webp' | 'png' | 'jpg') => string;
    };

    const resumes = new Map<string, ListedCard>();
    const excludedSetIds = await this.getExcludedSetIds();
    const remember = (cards: ListedCard[]) => {
      for (const card of cards) {
        if (!isCardInSets(card.id, excludedSetIds)) resumes.set(card.id, card);
      }
    };

    if (normalizedName.length >= 2) {
      const byName = (await this.client.card.list(
        new Query().like('name', normalizedName).paginate(1, 40),
      )) as ListedCard[];
      remember(byName);
    }

    if (parsedNumber) {
      for (const variant of localIdQueryVariants(parsedNumber)) {
        const byNumber = (await this.client.card
          .list(new Query().equal('localId', variant).paginate(1, 24))
          .catch((error) => {
            this.logger.warn(`Query localId "${variant}" fallita: ${error}`);
            return [];
          })) as ListedCard[];
        remember(byNumber);
      }
    }

    const ranked = pickIdentifyResults(
      rankIdentifyCandidates(
        [...resumes.values()].map((card) => ({
          id: card.id,
          name: card.name,
          localId: card.localId || localIdFromCardId(card.id),
        })),
        { name: normalizedName, number },
      ),
    );

    const items = await Promise.all(
      ranked.map(async (hit) => {
        const resume = resumes.get(hit.id);
        const detail = await this.getCardDetail(hit.id);
        const image =
          resume?.image && resume.getImageURL
            ? resume.getImageURL('low', 'webp')
            : (detail?.image ?? null);
        return {
          id: hit.id,
          name: hit.name,
          image,
          localId: hit.localId,
          set: detail?.set ?? null,
          score: hit.score,
          exactNumber: hit.exactNumber,
        };
      }),
    );

    const dto: IdentifyCardsDto = { items };
    await this.redis.setJSON(cacheKey, dto, SEARCH_CACHE_TTL_SECONDS);
    return dto;
  }

  private async runCardSearch(
    cacheKey: string,
    searchQuery: Query,
    page: number,
    limit: number,
    lang: TcgdexLanguage = 'en',
  ): Promise<PaginatedCardSearchDto> {
    const cached = await this.redis.getJSON<PaginatedCardSearchDto>(cacheKey);
    if (cached) {
      return cached;
    }

    const results = await this.clients[lang].card.list(searchQuery);
    const kept = isInternationalLanguage(lang)
      ? await this.withoutExcludedCards(results)
      : results;

    const items = await Promise.all(
      kept.map(async (card) => {
        const appId = qualifyCatalogId(card.id, lang);
        const detail = await this.getCardDetail(appId);
        return {
          id: appId,
          name: card.name,
          image: card.image
            ? card.getImageURL('low', 'webp')
            : (detail?.image ?? null),
          set: detail?.set ?? null,
        } satisfies CardSearchResultDto;
      }),
    );

    const dto: PaginatedCardSearchDto = {
      items,
      page,
      // TCGdex non espone un totale: se la pagina è piena, probabilmente ce n'è
      // un'altra. Si conta prima del filtro Pocket, che può accorciare la pagina.
      hasMore: results.length >= limit,
    };

    await this.redis.setJSON(cacheKey, dto, SEARCH_CACHE_TTL_SECONDS);
    return dto;
  }

  async getFeaturedCards(limit: number): Promise<FeaturedCardDto[]> {
    const cacheKey = `catalog:cards:featured:v2:${limit}`;
    const cached = await this.redis.getJSON<FeaturedCardDto[]>(cacheKey);
    if (cached) {
      return cached;
    }

    const latestSetId = await this.findMostRecentMainlineSetId();
    if (!latestSetId) {
      return [];
    }

    const selectedIds = await this.selectFeaturedCardIds(latestSetId, limit);

    const cards = await Promise.all(
      selectedIds.map((id) => this.client.card.get(id)),
    );

    const featured: FeaturedCardDto[] = cards
      .filter((card): card is NonNullable<typeof card> => card !== null)
      .map((card) => ({
        id: card.id,
        name: card.name,
        image: card.image ? card.getImageURL('high', 'webp') : null,
        rarity: displayRarity(card.rarity),
        hp: card.hp ?? null,
        types: card.types ?? [],
        set: { id: card.set.id, name: card.set.name },
      }));

    await this.redis.setJSON(cacheKey, featured, CACHE_TTL_SECONDS);
    return featured;
  }

  // Elenco delle espansioni come lo mostra l'app: in giapponese con il
  // supplemento; nei cataloghi asiatici senza le espansioni senza carte (i
  // segnaposto di TCGdex, come i "三連音爆" con codice CS).
  private async getCatalogExpansions(lang: CatalogLanguage): Promise<CachedExpansion[]> {
    const all = isTcgdexLanguage(lang) ? await this.getAllExpansionsCached(lang) : [];
    if (lang === 'en') return all;
    return withSupplementSets(all, lang).filter((expansion) => (expansion.listed ?? 1) > 0);
  }

  private async getAllExpansionsCached(lang: TcgdexLanguage = 'en'): Promise<CachedExpansion[]> {
    const cacheKey = languageCacheKey('catalog:expansions:all:v3', lang);
    const client = this.clients[lang];
    const cached = await this.redis.getJSON<CachedExpansion[]>(cacheKey);
    if (cached) {
      return cached;
    }

    // Senza paginate TCGdex restituisce l'intero elenco di set (centinaia).
    // I resume non hanno serie/releaseDate: arricchiamo a batch per filtrare
    // Pocket e ordinare per data.
    const resumes = await client.set.list(
      new Query().sort('releaseDate', 'DESC'),
    );

    const expansions: CachedExpansion[] = [];
    for (let i = 0; i < resumes.length; i += SET_DETAIL_CONCURRENCY) {
      const batch = resumes.slice(i, i + SET_DETAIL_CONCURRENCY);
      const details = await Promise.all(
        batch.map((resume) =>
          client.set.get(resume.id).catch((error) => {
            this.logger.warn(`Dettaglio set ${resume.id} fallito: ${error}`);
            return null;
          }),
        ),
      );
      for (const set of details) {
        if (!set || EXCLUDED_SERIES_SET.has(set.serie.id)) {
          continue;
        }
        // I cataloghi asiatici elencano anche espansioni ancora senza carte
        // (in cinese molti "三連音爆"): vuote, non servono.
        if (lang !== 'en' && set.cardCount.total === 0) {
          continue;
        }
        // La sigla c'è nei dati TCGdex ma non nei tipi dell'SDK.
        const abbreviation = (set as { abbreviation?: { official?: string } }).abbreviation;
        expansions.push({
          ...this.toExpansionDto(set),
          abbreviation: abbreviation?.official ?? null,
          listed: set.cards?.length ?? 0,
        });
      }
    }

    expansions.sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
    await this.redis.setJSON(cacheKey, expansions, CACHE_TTL_SECONDS);
    return expansions;
  }

  private toExpansionDto(set: {
    id: string;
    name: string;
    logo?: string;
    releaseDate: string;
    cardCount: { total: number; official: number };
    serie: { id: string; name: string };
  }): ExpansionDto {
    return {
      id: set.id,
      name: set.name,
      logo: set.logo ? `${set.logo}.png` : null,
      releaseDate: set.releaseDate,
      cardCount: {
        total: set.cardCount.total,
        official: set.cardCount.official,
      },
      serie: { id: set.serie.id, name: set.serie.name },
    };
  }

  private encodeCursor(offset: number): string {
    return Buffer.from(String(offset), 'utf8').toString('base64url');
  }

  private decodeCursor(cursor?: string): number {
    if (!cursor) {
      return 0;
    }
    try {
      const raw = Buffer.from(cursor, 'base64url').toString('utf8');
      const offset = Number.parseInt(raw, 10);
      return Number.isFinite(offset) && offset >= 0 ? offset : 0;
    } catch {
      return 0;
    }
  }

  private async findMostRecentMainlineSetId(): Promise<string | null> {
    const query = new Query().sort('releaseDate', 'DESC').paginate(1, 40);
    const resumes = await this.client.set.list(query);

    for (const resume of resumes) {
      if (resume.cardCount.total === 0) {
        continue;
      }
      const set = await this.client.set.get(resume.id);
      // I set appena usciti spesso non hanno ancora gli artwork: saltarli,
      // altrimenti la home mostra solo il nome dentro un riquadro vuoto.
      if (
        set &&
        !EXCLUDED_SERIES_SET.has(set.serie.id) &&
        set.cards.some((card) => Boolean(card.image))
      ) {
        return set.id;
      }
    }

    return null;
  }

  private async selectFeaturedCardIds(
    setId: string,
    limit: number,
  ): Promise<string[]> {
    const selected: string[] = [];
    const seen = new Set<string>();

    for (const rarity of RARITY_PRIORITY) {
      if (selected.length >= limit) {
        break;
      }
      const query = new Query().equal('set.id', setId).equal('rarity', rarity);
      const matches = await this.client.card.list(query).catch((error) => {
        this.logger.warn(
          `Query rarità "${rarity}" fallita per il set ${setId}: ${error}`,
        );
        return [];
      });
      for (const match of matches) {
        if (!match.image || seen.has(match.id)) {
          continue;
        }
        seen.add(match.id);
        selected.push(match.id);
      }
    }

    if (selected.length < limit) {
      // Fallback: il set non espone abbastanza carte nelle rarità "alte"
      // note, quindi completiamo con le prime carte del set nell'ordine
      // ufficiale, a prescindere dalla rarità.
      const set = await this.client.set.get(setId);
      if (set) {
        for (const card of set.cards) {
          if (selected.length >= limit) {
            break;
          }
          if (!card.image || seen.has(card.id)) {
            continue;
          }
          seen.add(card.id);
          selected.push(card.id);
        }
      }
    }

    return selected.slice(0, limit);
  }
}
