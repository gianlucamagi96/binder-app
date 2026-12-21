import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { McpServer, type AuthInfo, type CallToolResult, type ContentBlock } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { BindersService } from '../binders/binders.service';
import { CONDITIONS, LANGUAGES, VARIANTS } from '../binders/card-attributes';
import {
  CATALOG_LANGUAGES,
  isInternationalLanguage,
  parseCatalogId,
  qualifyCatalogId,
  type CatalogLanguage,
} from '../catalog/catalog-language';
import type { FeaturedCardDto } from '../catalog/catalog.types';
import { CardTagsService, MAX_TAG_LENGTH } from '../catalog/card-tags.service';
import { CARD_TYPES, TcgdexService } from '../catalog/tcgdex.service';
import { CollectionService } from '../collection/collection.service';
import { OwnedCardsService } from '../collection/owned-cards.service';
import { RATE_LIMITS, RateLimitService } from '../rate-limit/rate-limit.service';
import { WISHLIST_PRIORITIES } from '../wishlist/dto/wishlist.dto';
import { WishlistService } from '../wishlist/wishlist.service';
import type { McpCaller } from './mcp-grants.service';
import { MCP_SCOPES, frontendUrl, grantedScopes } from './mcp.config';

const SERVER_INFO = { name: 'binder', title: 'Binder', version: '1.0.0' };

const INSTRUCTIONS = `Binder è un album digitale di carte Pokémon. Ogni utente ha dei binder (raccoglitori) fatti di pagine con una griglia di tasche (righe × colonne).
- Tipi di binder: FREE (libero), EXPANSION (checklist di una o più espansioni: ogni carta del set ha già la sua tasca, quantity 0 = mancante), ARTIST (checklist delle carte di un illustratore), COLLECTION ("Le mie carte": le carte possedute).
- Le pagine si contano da 1. Le tasche (slot) di una pagina si contano da 1, per righe da sinistra a destra: in un binder 3×3 la tasca 1 è in alto a sinistra e la 9 in basso a destra.
- Cataloghi (parametro language): en inglese (predefinito), it italiano, ja giapponese, zh-tw cinese tradizionale, zh-cn cinese semplificato. Una stessa carta in lingue diverse è una carta diversa, con il suo id.
- Gli id hanno il prefisso del catalogo, tranne l'inglese: carte "sv03.5-025", "it:sv03.5-025", "ja:SV2a-025", "zh-tw:SV2a-025", "zh-cn:CBB1C-0107"; espansioni "sv03.5", "it:sv03.5", "ja:SV2a", "zh-cn:CBB1C". Prendili da search_cards e search_expansions.
- Nei cataloghi giapponese e cinesi name è il nome originale (ピカチュウ, 皮卡丘) e nameEn quello inglese: si cerca con l'uno o con l'altro (es. query "pikachu" con language "ja").
- La query di search_cards capisce anche i tag di ricerca, combinabili col nome: illustratore ("pikachu kanda"), rarità ("charizard sar", "full art", "oro"), tipo ("fuoco"), meccanica ("vmax", "fase 2"), generazione o regione ("gen 1", "alola"), varianti ("prima edizione", "master ball"), regolamento ("regolamento h"), Pokémon di un allenatore ("misty"), "evoluzioni di eevee". Funzionano in tutti i cataloghi. get_card elenca i tag di una carta.
- L'utente può dare alle carte tag personali (tag_card, untag_card): sono cercabili come gli altri, solo da lui.
- Una carta con quantity ≥ 1 è posseduta; con quantity 0 è solo segnata come mancante.
- Per "cosa mi manca" usa get_missing_cards, per "dove ho messo una carta" find_in_collection.
- Le wishlist sono liste di carte desiderate (STANDARD) o da cercare in fiera (MARKET, con priorità).
- Prima di modificare, leggi lo stato con get_binder: i tool di scrittura non sovrascrivono mai una tasca occupata e non agiscono in blocco.`;

const PAGE_SIZE = { default: 20, max: 50 };

const binderId = z.string().min(1).max(64).describe('Id del binder, da list_binders');
const pageNumber = z.number().int().min(1).max(500).describe('Numero di pagina, da 1');
const slotNumber = z
  .number()
  .int()
  .min(1)
  .max(100)
  .describe('Numero della tasca nella pagina, da 1 (in alto a sinistra) a righe×colonne, per righe');
const cardId = z.string().min(1).max(80).describe('Id della carta nel catalogo, da search_cards');
const wishlistId = z.string().min(1).max(64).describe('Id della wishlist, da list_wishlists');
const cursor = z.string().max(20).optional().describe('Cursore restituito dalla chiamata precedente');
const language = z
  .enum(CATALOG_LANGUAGES)
  .optional()
  .describe('Catalogo: en (inglese, predefinito), it (italiano), ja (giapponese), zh-tw (cinese tradizionale), zh-cn (cinese semplificato)');
const setIdParam = z
  .string()
  .min(1)
  .max(40)
  .describe('Id dell\'espansione da search_expansions, es. "sv03.5" o "ja:SV2a": il prefisso indica il catalogo');

type ToolOutput = { summary: string; data: Record<string, unknown>; extra?: ContentBlock[] };

/** Errore pensato per il modello: messaggio chiaro e, se serve, cosa fare. */
class ToolError extends Error {}

const decodeCursor = (value?: string) => {
  const offset = Number(value ?? 0);
  return Number.isInteger(offset) && offset >= 0 ? offset : 0;
};

const compact = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== null && v !== undefined && v !== ''),
  ) as Partial<T>;

// Scansioni di PokéCottage (cinesi) e di Scrydex (giapponesi appena uscite):
// solo per il browser dell'utente (i termini dei siti vietano di
// ridistribuirle), mai ai connettori.
const BROWSER_ONLY_IMAGES = [
  'https://pokecottagecdn.com/',
  'https://images.squarespace-cdn.com/',
  'https://images.scrydex.com/',
];

/**
 * Immagine pubblica di una carta. Le scansioni italiane servite da PokiFrame
 * sono pensate solo per il browser dell'utente: ai connettori si passa il
 * ripiego (la stessa carta su TCGdex). Quelle di PokéCottage non hanno
 * ripiego: nessuna immagine. Le immagini locali stanno sul frontend.
 */
export function publicCardImage(image: string | null | undefined): string | null {
  if (!image) return null;
  const hash = image.indexOf('#fallback=');
  const url = hash >= 0 ? decodeURIComponent(image.slice(hash + 10)) : image;
  if (BROWSER_ONLY_IMAGES.some((prefix) => url.startsWith(prefix))) return null;
  return url.startsWith('/') ? `${frontendUrl()}${url}` : url;
}

/**
 * Espansione da un id di search_expansions ("ja:SV2a") oppure senza prefisso
 * con la lingua a parte ("SV2a" + ja): catalogo, id TCGdex e id dell'app.
 */
export function resolveSetId(setId: string, language?: CatalogLanguage) {
  const ref = parseCatalogId(setId);
  const prefixed = ref.id !== setId;
  if (prefixed && language && language !== ref.lang) {
    throw new ToolError(
      `L'espansione "${setId}" è del catalogo ${ref.lang}, non ${language}: togli language o usa l'id dell'espansione in quel catalogo.`,
    );
  }
  const lang = prefixed ? ref.lang : (language ?? 'en');
  return { lang, id: ref.id, appId: qualifyCatalogId(ref.id, lang) };
}

function cardSummary(card: FeaturedCardDto | null | undefined, id: string) {
  if (!card) return { id };
  return compact({
    id: card.id,
    name: card.name,
    nameEn: card.nameEn,
    set: card.set.name,
    setId: card.set.id,
    rarity: card.rarity && card.rarity !== 'None' ? card.rarity : undefined,
    catalog: catalogOf(card.id),
    image: publicCardImage(card.image),
  });
}

/** Catalogo di una carta, se non è l'inglese ("ja:SV2a-025" → "ja"). */
function catalogOf(id: string): CatalogLanguage | undefined {
  const { lang } = parseCatalogId(id);
  return lang === 'en' ? undefined : lang;
}

const slotView = (position: number) => position + 1;

/** Numero della carta nell'espansione, dall'id ("sv03.5-025" → "025"). */
const cardNumber = (id: string) => id.slice(id.lastIndexOf('-') + 1);

/** Minuscolo e senza accenti, per confrontare i nomi. */
const normalize = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Solo i campi indicati: undefined = non cambiare, null = togliere. */
const compactChanges = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;

/** Come Promise.all su items.map(fn), ma al più `limit` chiamate insieme. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) results[i] = await fn(items[i]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Tool MCP di Binder. Il server si costruisce a ogni richiesta (trasporto
 * stateless) per l'utente del token: ogni tool lavora solo sui suoi dati
 * tramite i service dell'app, e senza binder:write i tool di scrittura non
 * compaiono nemmeno.
 */
@Injectable()
export class McpToolsService {
  private readonly logger = new Logger('McpTools');

  constructor(
    private readonly binders: BindersService,
    private readonly catalog: TcgdexService,
    private readonly collection: CollectionService,
    private readonly ownership: OwnedCardsService,
    private readonly rateLimit: RateLimitService,
    private readonly wishlists: WishlistService,
    private readonly cardTags: CardTagsService,
  ) {}

  createServer(authInfo?: AuthInfo): McpServer {
    const server = new McpServer(SERVER_INFO, { instructions: INSTRUCTIONS });
    const caller = authInfo?.extra as McpCaller | undefined;
    if (!caller) return server;
    const scopes = grantedScopes(caller.scopes);
    if (scopes.has(MCP_SCOPES.read)) this.registerReadTools(server, caller);
    if (scopes.has(MCP_SCOPES.write)) this.registerWriteTools(server, caller);
    return server;
  }

  private registerReadTools(server: McpServer, caller: McpCaller) {
    const readOnly = { readOnlyHint: true, openWorldHint: false };

    server.registerTool(
      'list_binders',
      {
        title: 'Elenca i binder',
        description:
          "Elenca i binder dell'utente (i più recenti per primi) con tipo, griglia, numero di pagine e, per i checklist, la percentuale di completamento. Paginato.",
        inputSchema: z.object({
          cursor,
          limit: z.number().int().min(1).max(PAGE_SIZE.max).optional().describe('Quanti binder (max 50, predefinito 20)'),
        }),
        annotations: readOnly,
      },
      (args) =>
        this.run('list_binders', caller, async () => {
          const all = await this.binders.findAll(caller.userId);
          const offset = decodeCursor(args.cursor);
          const limit = args.limit ?? PAGE_SIZE.default;
          const items = all.slice(offset, offset + limit).map((b) => ({
            id: b.id,
            name: b.name,
            type: b.type,
            grid: `${b.rows}x${b.cols}`,
            pages: b.totalPages,
            completion: b.completion === null ? null : Math.round(b.completion * 1000) / 1000,
          }));
          const next = offset + limit < all.length ? String(offset + limit) : null;
          return {
            summary: `${all.length} binder in tutto, mostrati ${items.length}${next ? ` (altri con cursor "${next}")` : ''}.`,
            data: { items, total: all.length, nextCursor: next },
          };
        }),
    );

    server.registerTool(
      'get_binder',
      {
        title: 'Apri un binder',
        description:
          'Mostra una pagina di un binder: le tasche occupate con carta, quantità, condizione, lingua e variante, e i numeri delle tasche vuote. Per le altre pagine usa il parametro page.',
        inputSchema: z.object({
          binderId,
          page: pageNumber.optional().describe('Pagina da mostrare (predefinita 1)'),
        }),
        annotations: readOnly,
      },
      (args) =>
        this.run('get_binder', caller, async () => {
          const binder = await this.binders.findOne(caller.userId, args.binderId, args.page);
          const filled = binder.page.slots
            .filter((s) => s.tcgdexCardId)
            .map((s) =>
              compact({
                slot: slotView(s.position),
                card: cardSummary(s.card, s.tcgdexCardId!),
                quantity: s.quantity,
                owned: s.quantity >= 1,
                condition: s.condition,
                language: s.language,
                variant: s.variant,
                graded: s.gradingCompany && s.grade ? `${s.gradingCompany} ${s.grade}` : undefined,
              }),
            );
          const emptySlots = binder.page.slots.filter((s) => !s.tcgdexCardId).map((s) => slotView(s.position));
          const { pageNumber: current } = binder.page;
          return {
            summary: `"${binder.name}" (${binder.type}, ${binder.rows}x${binder.cols}), pagina ${current} di ${binder.totalPages}: ${filled.length} tasche occupate, ${emptySlots.length} vuote.`,
            data: {
              binder: compact({
                id: binder.id,
                name: binder.name,
                type: binder.type,
                grid: `${binder.rows}x${binder.cols}`,
                slotsPerPage: binder.rows * binder.cols,
                totalPages: binder.totalPages,
                expansionIds: binder.expansionIds.length ? binder.expansionIds : undefined,
              }),
              page: current,
              slots: filled,
              emptySlots,
              nextPage: current < binder.totalPages ? current + 1 : null,
            },
          };
        }),
    );

    server.registerTool(
      'search_cards',
      {
        title: 'Cerca carte',
        description:
          'Cerca carte nel catalogo per nome (anche con il numero, es. "pikachu 25/165"), espansione, tipo e rarità. La query accetta anche i tag di ricerca, in tutti i cataloghi: illustratore, rarità, tipo, meccanica, generazione, varianti e i tag personali dell\'utente (es. "pikachu kanda", "charizard sar fuoco"). Nei cataloghi ja, zh-tw e zh-cn il nome può essere originale o inglese. Con solo setId elenca le carte dell\'espansione, in qualunque catalogo. Tipo e rarità funzionano solo nei cataloghi en e it. Restituisce gli id da usare negli altri tool.',
        inputSchema: z.object({
          query: z.string().trim().min(2).max(100).optional().describe('Nome della carta, eventualmente con numero, espansione o tag (es. "pikachu kanda")'),
          setId: setIdParam.optional().describe('Solo carte di questa espansione (id da search_expansions, es. "ja:SV2a"): fissa anche il catalogo'),
          type: z.enum(CARD_TYPES).optional().describe('Tipo di Pokémon, in inglese'),
          rarity: z
            .string()
            .trim()
            .min(2)
            .max(60)
            .optional()
            .describe('Rarità o parte del suo nome nella lingua del catalogo, es. "illustration rare" o "rara illustrazione"'),
          language,
          page: z.number().int().min(1).max(50).optional().describe('Pagina dei risultati (predefinita 1)'),
          limit: z.number().int().min(1).max(PAGE_SIZE.max).optional().describe('Risultati per pagina (max 50, predefinito 10)'),
        }),
        annotations: readOnly,
      },
      (args) =>
        this.run('search_cards', caller, async () => {
          const set = args.setId ? resolveSetId(args.setId, args.language) : null;
          const lang = set?.lang ?? args.language ?? 'en';
          const limit = args.limit ?? 10;
          const page = args.page ?? 1;
          let result: {
            items: { id: string; name: string; nameEn?: string; image: string | null; set: { id: string; name: string } | null }[];
            hasMore: boolean;
            total?: number;
            approximate?: boolean;
          };
          if (args.type || args.rarity) {
            if (!isInternationalLanguage(lang)) {
              throw new ToolError(
                `Tipo e rarità si filtrano solo nei cataloghi en e it. Nel catalogo ${lang} cerca per nome (query) o elenca le carte di un'espansione (setId).`,
              );
            }
            result = await this.catalog.searchCardsByAttributes(
              { name: args.query, setId: set?.id, type: args.type, rarity: args.rarity },
              limit,
              page,
              lang,
            );
          } else if (args.query) {
            result = await this.catalog.searchCards(args.query, limit, page, lang, {
              setIds: set ? [set.id] : undefined,
              personal: await this.cardTags.searchMap(caller.userId),
            });
          } else if (set) {
            result = isInternationalLanguage(lang)
              ? await this.catalog.searchCardsByAttributes({ setId: set.id }, limit, page, lang)
              : await this.expansionCards(set, limit, page);
          } else {
            throw new ToolError('Indica almeno query, oppure setId, type o rarity.');
          }
          const items = result.items.map((card) =>
            compact({
              id: card.id,
              name: card.name,
              nameEn: card.nameEn,
              set: card.set ? compact({ id: card.set.id, name: card.set.name }) : undefined,
              image: publicCardImage(card.image),
            }),
          );
          return {
            summary:
              items.length === 0
                ? 'Nessuna carta trovata: prova un nome diverso, un altro catalogo (language) o meno filtri.'
                : `${result.total ?? items.length} risultati${result.approximate ? ' (approssimati: nessuna corrispondenza esatta)' : ''}, pagina ${page}.`,
            data: compact({
              items,
              page,
              hasMore: result.hasMore,
              total: result.total,
              approximate: result.approximate || undefined,
            }),
          };
        }),
    );

    server.registerTool(
      'search_expansions',
      {
        title: 'Cerca espansioni',
        description:
          'Cerca le espansioni (set) di un catalogo per nome, serie o sigla (nei cataloghi ja, zh-tw e zh-cn anche col nome inglese, es. "151"). Gli id, con il prefisso del catalogo tranne l\'inglese ("ja:SV2a", "zh-cn:CBB1C"), vanno in search_cards (setId), get_missing_cards (setId) e create_binder (expansionIds).',
        inputSchema: z.object({
          query: z.string().trim().min(1).max(100).optional().describe('Nome, serie o sigla, es. "151" o "Scarlet"'),
          language,
          cursor,
          limit: z.number().int().min(1).max(PAGE_SIZE.max).optional().describe('Quante espansioni (max 50, predefinito 20)'),
        }),
        annotations: readOnly,
      },
      (args) =>
        this.run('search_expansions', caller, async () => {
          const lang = args.language ?? 'en';
          const result = await this.catalog.listExpansions(
            args.limit ?? PAGE_SIZE.default,
            args.cursor,
            args.query,
            lang,
          );
          const items = result.items.map((set) =>
            compact({
              id: qualifyCatalogId(set.id, lang),
              name: set.name,
              nameEn: set.nameEn,
              serie: set.serie.name,
              releaseDate: set.releaseDate,
              cards: set.cardCount.total,
            }),
          );
          return {
            summary: `${result.total} espansioni trovate, mostrate ${items.length}.`,
            data: { items, total: result.total, nextCursor: result.nextCursor },
          };
        }),
    );

    server.registerTool(
      'get_card',
      {
        title: 'Dettaglio carta',
        description:
          "Dettaglio di una carta del catalogo (nome, espansione, rarità, tipi, PS, immagine), i suoi tag di ricerca (automatici e personali) e dove l'utente la possiede. Con includeImage aggiunge l'immagine della carta.",
        inputSchema: z.object({
          cardId,
          includeImage: z.boolean().optional().describe("Allega l'immagine della carta (predefinito false)"),
        }),
        annotations: readOnly,
      },
      (args) =>
        this.run('get_card', caller, async () => {
          const card = await this.catalog.getCardDetail(args.cardId);
          if (!card) {
            throw new ToolError(`Carta "${args.cardId}" non trovata: cerca l'id con search_cards.`);
          }
          const [ownership, tags, personalTags] = await Promise.all([
            this.ownership.status(caller.userId, card.id),
            this.catalog.getCardTags(card.id).catch(() => null),
            this.cardTags.forCard(caller.userId, card.id),
          ]);
          const image = publicCardImage(card.image);
          const extra = args.includeImage && image ? await this.imageContent(image) : undefined;
          return {
            summary: `${card.name} (${card.set.name})${ownership.owned ? ', posseduta' : ', non posseduta'}.`,
            data: {
              card: compact({
                ...cardSummary(card, card.id),
                types: card.types.length ? card.types : undefined,
                hp: card.hp,
              }),
              tags: tags?.map((tag) => ({ label: tag.label, group: tag.group, query: tag.query })) ?? [],
              personalTags: personalTags.map((tag) => tag.tag),
              owned: ownership.owned,
              inBinders: ownership.elsewhere.map((b) => ({
                binderId: b.binderId,
                name: b.name,
                page: b.pageNumber,
                quantity: b.quantity,
              })),
            },
            extra,
          };
        }),
    );

    server.registerTool(
      'get_collection_stats',
      {
        title: 'Statistiche della collezione',
        description:
          'Totali della collezione (carte diverse possedute, copie, binder per tipo) e completamento delle espansioni di cui si possiede almeno una carta, dal più completo. Paginato sulle espansioni.',
        inputSchema: z.object({
          cursor,
          limit: z.number().int().min(1).max(100).optional().describe('Quante espansioni (max 100, predefinito 20)'),
        }),
        annotations: readOnly,
      },
      (args) =>
        this.run('get_collection_stats', caller, async () => {
          const stats = await this.collection.stats(caller.userId);
          const offset = decodeCursor(args.cursor);
          const limit = args.limit ?? PAGE_SIZE.default;
          const next = offset + limit < stats.sets.length ? String(offset + limit) : null;
          return {
            summary: `${stats.uniqueCards} carte diverse possedute (${stats.copies} copie) in ${stats.binders} binder, da ${stats.sets.length} espansioni.`,
            data: {
              totals: {
                uniqueCards: stats.uniqueCards,
                copies: stats.copies,
                binders: stats.binders,
                bindersByType: stats.bindersByType,
                expansions: stats.sets.length,
              },
              sets: stats.sets.slice(offset, offset + limit),
              nextCursor: next,
            },
          };
        }),
    );

    server.registerTool(
      'get_missing_cards',
      {
        title: 'Carte mancanti',
        description:
          "Le carte che mancano all'utente: in un binder checklist (binderId, con pagina e tasca dove vanno) oppure in un'intera espansione (setId, confrontata con le carte possedute nella lingua di quel catalogo: \"sv03.5\" inglese, \"it:sv03.5\" italiano, \"ja:SV2a\" giapponese, \"zh-cn:CBB1C\" cinese semplificato). Indica uno solo dei due. Paginato.",
        inputSchema: z.object({
          binderId: binderId.optional().describe('Binder EXPANSION o ARTIST, da list_binders'),
          setId: setIdParam.optional(),
          language: language.describe('Catalogo di setId, se l\'id non ha già il prefisso'),
          cursor,
          limit: z.number().int().min(1).max(100).optional().describe('Quante carte (max 100, predefinito 50)'),
        }),
        annotations: readOnly,
      },
      (args) =>
        this.run('get_missing_cards', caller, async () => {
          if (Boolean(args.binderId) === Boolean(args.setId)) {
            throw new ToolError('Indica binderId oppure setId (uno solo dei due).');
          }
          const offset = decodeCursor(args.cursor);
          const limit = args.limit ?? 50;
          const page = <T>(all: T[]) => ({
            slice: all.slice(offset, offset + limit),
            next: offset + limit < all.length ? String(offset + limit) : null,
          });

          if (args.binderId) {
            const { binder, total, missing } = await this.binders.missingCards(caller.userId, args.binderId);
            const { slice, next } = page(missing);
            const cards = await mapLimit(slice, 8, (m) => this.catalog.getCardDetail(m.cardId));
            const items = slice.map((m, i) =>
              compact({
                id: m.cardId,
                number: cardNumber(m.cardId),
                name: cards[i]?.name,
                set: cards[i]?.set.name,
                page: m.pageNumber,
                slot: slotView(m.position),
              }),
            );
            return {
              summary: `Nel binder "${binder.name}" mancano ${missing.length} carte su ${total} (ne hai ${total - missing.length}).${next ? ` Altre con cursor "${next}".` : ''}`,
              data: { binderId: binder.id, total, owned: total - missing.length, missing: missing.length, items, nextCursor: next },
            };
          }

          const set = resolveSetId(args.setId!, args.language);
          const summary = await this.catalog.getExpansionSummary(set.appId);
          if (!summary) {
            throw new ToolError(`Espansione "${args.setId}" non trovata: cerca l'id con search_expansions.`);
          }
          const owned = await this.ownership.ownedIdSet(caller.userId);
          const missing = summary.cards.filter((card) => !owned.has(card.id));
          // Giapponese e cinesi: anche il nome inglese di ogni carta.
          const englishNames = isInternationalLanguage(set.lang)
            ? new Map<string, string>()
            : await this.catalog
                .getExpansionDetail(set.id, set.lang)
                .then((detail) => new Map(detail.cards.flatMap((card) => (card.nameEn ? [[card.id, card.nameEn] as const] : []))))
                .catch(() => new Map<string, string>());
          const { slice, next } = page(missing);
          const total = summary.cards.length;
          return {
            summary: `Dell'espansione ${summary.name} ti mancano ${missing.length} carte su ${total} (ne hai ${total - missing.length}).${next ? ` Altre con cursor "${next}".` : ''}`,
            data: {
              setId: set.appId,
              set: summary.name,
              total,
              owned: total - missing.length,
              missing: missing.length,
              items: slice.map((card) =>
                compact({ id: card.id, number: card.localId, name: card.name, nameEn: englishNames.get(card.id) }),
              ),
              nextCursor: next,
            },
          };
        }),
    );

    server.registerTool(
      'find_in_collection',
      {
        title: 'Trova una carta nella collezione',
        description:
          'Dove si trovano le copie possedute di una carta: binder, pagina, tasca, quantità, condizione, lingua, variante e gradazione. Cerca per cardId esatto oppure per nome (query, confrontata con nome, nome inglese ed espansione delle carte possedute). "Le mie carte" (COLLECTION) elenca tutte le carte possedute; gli altri binder sono gli album veri e propri.',
        inputSchema: z.object({
          cardId: cardId.optional(),
          query: z.string().trim().min(2).max(100).optional().describe('Nome della carta, es. "charizard" o "charizard 151"'),
          cursor,
          limit: z.number().int().min(1).max(PAGE_SIZE.max).optional().describe('Quante carte (max 50, predefinito 10)'),
        }),
        annotations: readOnly,
      },
      (args) =>
        this.run('find_in_collection', caller, async () => {
          if (Boolean(args.cardId) === Boolean(args.query)) {
            throw new ToolError('Indica cardId oppure query (uno solo dei due).');
          }
          const copies = await this.binders.ownedCopies(caller.userId, args.cardId ? [args.cardId] : undefined);
          const byCard = new Map<string, typeof copies>();
          for (const copy of copies) byCard.set(copy.cardId, [...(byCard.get(copy.cardId) ?? []), copy]);
          const ids = [...byCard.keys()];
          const details = await mapLimit(ids, 8, (id) => this.catalog.getCardDetail(id).catch(() => null));
          let found = ids.map((id, i) => ({ id, card: details[i] }));
          if (args.query) {
            const tokens = normalize(args.query).split(/\s+/).filter(Boolean);
            found = found.filter(({ card }) => {
              if (!card) return false;
              const text = normalize(`${card.name} ${card.nameEn ?? ''} ${card.set.name} ${card.set.id}`);
              return tokens.every((token) => text.includes(token));
            });
          }
          const offset = decodeCursor(args.cursor);
          const limit = args.limit ?? 10;
          const next = offset + limit < found.length ? String(offset + limit) : null;
          const items = found.slice(offset, offset + limit).map(({ id, card }) => ({
            card: compact({ ...cardSummary(card, id), image: undefined }),
            locations: byCard.get(id)!.map((copy) =>
              compact({
                binderId: copy.binder.id,
                binder: copy.binder.name,
                binderType: copy.binder.type,
                page: copy.pageNumber,
                slot: slotView(copy.position),
                quantity: copy.quantity,
                condition: copy.condition,
                language: copy.language,
                variant: copy.variant,
                graded: copy.gradingCompany && copy.grade ? `${copy.gradingCompany} ${copy.grade}` : undefined,
              }),
            ),
          }));
          const what = args.cardId ? `"${args.cardId}"` : `"${args.query}"`;
          return {
            summary:
              found.length === 0
                ? `Nessuna carta posseduta corrisponde a ${what}.${args.query ? ' Prova un altro nome o cerca nel catalogo con search_cards.' : ''}`
                : `${found.length} ${found.length === 1 ? 'carta posseduta corrisponde' : 'carte possedute corrispondono'} a ${what}.${next ? ` Altre con cursor "${next}".` : ''}`,
            data: { items, total: found.length, nextCursor: next },
          };
        }),
    );

    server.registerTool(
      'list_wishlists',
      {
        title: 'Elenca le wishlist',
        description:
          "Le wishlist dell'utente con tipo e numero di carte. STANDARD: lista dei desideri; MARKET: lista da fiera, con priorità.",
        inputSchema: z.object({}),
        annotations: readOnly,
      },
      () =>
        this.run('list_wishlists', caller, async () => {
          const lists = await this.wishlists.listWishlists(caller.userId);
          const items = lists.map((w) => ({ id: w.id, name: w.name, type: w.type, cards: w.itemCount }));
          return {
            summary: items.length ? `${items.length} wishlist.` : 'Nessuna wishlist: add_to_wishlist ne crea una alla prima carta.',
            data: { items },
          };
        }),
    );

    server.registerTool(
      'get_wishlist',
      {
        title: 'Apri una wishlist',
        description:
          "Le carte di una wishlist con priorità, nota e se l'utente le possiede già. Le liste da fiera (MARKET) sono in ordine di priorità. Paginato.",
        inputSchema: z.object({
          wishlistId: wishlistId,
          cursor,
          limit: z.number().int().min(1).max(PAGE_SIZE.max).optional().describe('Quante carte (max 50, predefinito 20)'),
        }),
        annotations: readOnly,
      },
      (args) =>
        this.run('get_wishlist', caller, async () => {
          const [wishlist, owned] = await Promise.all([
            this.wishlists.getWishlist(caller.userId, args.wishlistId, { prices: false }),
            this.ownership.ownedIdSet(caller.userId),
          ]);
          const offset = decodeCursor(args.cursor);
          const limit = args.limit ?? PAGE_SIZE.default;
          const next = offset + limit < wishlist.items.length ? String(offset + limit) : null;
          const items = wishlist.items.slice(offset, offset + limit).map((item) =>
            compact({
              card: compact({ ...cardSummary(item.card, item.tcgdexCardId), image: undefined }),
              priority: item.priority,
              note: item.note,
              owned: owned.has(item.tcgdexCardId),
            }),
          );
          const ownedCount = wishlist.items.filter((item) => owned.has(item.tcgdexCardId)).length;
          return {
            summary: `"${wishlist.name}" (${wishlist.type}): ${wishlist.items.length} carte, di cui ${ownedCount} già possedute.${next ? ` Altre con cursor "${next}".` : ''}`,
            data: {
              wishlist: { id: wishlist.id, name: wishlist.name, type: wishlist.type },
              items,
              total: wishlist.items.length,
              nextCursor: next,
            },
          };
        }),
    );
  }

  /** Carte di un'espansione nei cataloghi ja, zh-tw e zh-cn, paginate qui. */
  private async expansionCards(set: ReturnType<typeof resolveSetId>, limit: number, page: number) {
    const detail = await this.catalog.getExpansionDetail(set.id, set.lang).catch(() => null);
    if (!detail) {
      throw new ToolError(`Espansione "${set.appId}" non trovata: cerca l'id con search_expansions.`);
    }
    const offset = (page - 1) * limit;
    return {
      items: detail.cards.slice(offset, offset + limit),
      hasMore: offset + limit < detail.cards.length,
      total: detail.cards.length,
    };
  }

  private registerWriteTools(server: McpServer, caller: McpCaller) {
    server.registerTool(
      'create_binder',
      {
        title: 'Crea un binder',
        description:
          "Crea un nuovo binder. FREE: vuoto, da riempire liberamente. EXPANSION: checklist con una tasca per ogni carta delle espansioni indicate. ARTIST: checklist delle carte di un illustratore. Le carte già possedute risultano subito possedute.",
        inputSchema: z.object({
          name: z.string().trim().min(1).max(80).describe('Nome del binder'),
          type: z.enum(['FREE', 'EXPANSION', 'ARTIST']).describe('Tipo di binder'),
          expansionIds: z
            .array(z.string().min(1).max(40))
            .min(1)
            .max(20)
            .optional()
            .describe('Solo per EXPANSION: id delle espansioni da search_expansions, con il prefisso del catalogo (es. "sv03.5", "ja:SV2a")'),
          artistName: z.string().trim().min(1).max(120).optional().describe("Solo per ARTIST: nome dell'illustratore"),
          rows: z.number().int().min(1).max(10).optional().describe('Righe per pagina (predefinito 3)'),
          cols: z.number().int().min(1).max(10).optional().describe('Colonne per pagina (predefinito 3)'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      (args) =>
        this.run('create_binder', caller, async () => {
          if (args.type === 'EXPANSION' && !args.expansionIds?.length) {
            throw new ToolError('Per un binder EXPANSION indica expansionIds (cercali con search_expansions).');
          }
          if (args.type === 'ARTIST' && !args.artistName) {
            throw new ToolError("Per un binder ARTIST indica artistName (il nome dell'illustratore).");
          }
          if (args.type === 'EXPANSION') {
            for (const id of args.expansionIds!) {
              if (!(await this.catalog.getExpansionSummary(id))) {
                throw new ToolError(`Espansione "${id}" non trovata: cerca l'id con search_expansions.`);
              }
            }
          }
          const binder = await this.binders.create(caller.userId, {
            name: args.name,
            type: args.type,
            expansionIds: args.type === 'EXPANSION' ? args.expansionIds : undefined,
            artistName: args.type === 'ARTIST' ? args.artistName : undefined,
            rows: args.rows ?? 3,
            cols: args.cols ?? 3,
          });
          return {
            summary: `Creato il binder "${binder.name}" (${binder.type}, ${binder.rows}x${binder.cols}, ${binder.totalPages === 1 ? '1 pagina' : `${binder.totalPages} pagine`}).`,
            data: {
              id: binder.id,
              name: binder.name,
              type: binder.type,
              grid: `${binder.rows}x${binder.cols}`,
              totalPages: binder.totalPages,
            },
          };
        }),
    );

    server.registerTool(
      'add_card_to_binder',
      {
        title: 'Metti una carta in un binder',
        description:
          "Mette una carta in un binder. Con page e slot usa quella tasca, che deve essere vuota (o contenere già la stessa carta). Con la sola page usa la prima tasca vuota di quella pagina. Senza posizione: se la carta ha già una tasca nel binder (es. il checklist di un'espansione) aggiorna quella, altrimenti usa la prima tasca vuota, aggiungendo una pagina se il binder è pieno. Non sovrascrive mai un'altra carta.",
        inputSchema: z.object({
          binderId,
          cardId,
          page: pageNumber.optional(),
          slot: slotNumber.optional().describe('Tasca della pagina (richiede page), da 1'),
          quantity: z.number().int().min(1).max(99).optional().describe('Copie possedute (predefinito 1)'),
          condition: z.enum(CONDITIONS).optional().describe('Condizione: NM, EX, GD, LP, PL, PO'),
          language: z.enum(LANGUAGES).optional().describe('Lingua della copia fisica'),
          variant: z.enum(VARIANTS).optional().describe('Variante di stampa'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      (args) =>
        this.run('add_card_to_binder', caller, async () => {
          if (args.slot !== undefined && args.page === undefined) {
            throw new ToolError('Per scegliere la tasca indica anche page.');
          }
          const { slot, pageNumber: page, mode } = await this.binders.placeCard(
            caller.userId,
            args.binderId,
            args.cardId,
            {
              pageNumber: args.page,
              position: args.slot !== undefined ? args.slot - 1 : undefined,
              quantity: args.quantity,
              condition: args.condition,
              language: args.language,
              variant: args.variant,
            },
          );
          const where = `pagina ${page}, tasca ${slotView(slot.position)}`;
          const how = {
            position: 'nella tasca indicata',
            checklist: 'nella tasca che aveva già nel binder',
            empty: 'nella prima tasca libera',
            new_page: 'in una nuova pagina aggiunta perché il binder era pieno',
          }[mode];
          return {
            summary: `${slot.card?.name ?? args.cardId} messa in ${where} (${how}), ${slot.quantity} ${slot.quantity === 1 ? 'copia' : 'copie'}.`,
            data: compact({
              binderId: args.binderId,
              page,
              slot: slotView(slot.position),
              card: cardSummary(slot.card, args.cardId),
              quantity: slot.quantity,
              condition: slot.condition,
              language: slot.language,
              variant: slot.variant,
              placement: mode,
            }),
          };
        }),
    );

    server.registerTool(
      'move_card',
      {
        title: 'Sposta una carta',
        description:
          "Sposta la carta di una tasca in un'altra tasca dello stesso binder, con quantità e attributi. Se la tasca di arrivo è occupata serve swap=true, che scambia le due carte; altrimenti l'operazione viene rifiutata.",
        inputSchema: z.object({
          binderId,
          from: z.object({ page: pageNumber, slot: slotNumber }).describe('Tasca di partenza'),
          to: z.object({ page: pageNumber, slot: slotNumber }).describe('Tasca di arrivo'),
          swap: z.boolean().optional().describe("Scambia le carte se l'arrivo è occupato (predefinito false)"),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      (args) =>
        this.run('move_card', caller, async () => {
          const result = await this.binders.moveCard(
            caller.userId,
            args.binderId,
            { pageNumber: args.from.page, position: args.from.slot - 1 },
            { pageNumber: args.to.page, position: args.to.slot - 1 },
            args.swap ?? false,
          );
          const from = `pagina ${args.from.page}, tasca ${args.from.slot}`;
          const to = `pagina ${args.to.page}, tasca ${args.to.slot}`;
          return {
            summary: result.swappedWith
              ? `Scambiate "${result.moved}" (ora in ${to}) e "${result.swappedWith}" (ora in ${from}).`
              : `"${result.moved}" spostata da ${from} a ${to}.`,
            data: compact({
              binderId: args.binderId,
              moved: result.moved,
              from: args.from,
              to: args.to,
              swappedWith: result.swappedWith,
            }),
          };
        }),
    );

    server.registerTool(
      'remove_card_from_binder',
      {
        title: 'Togli una carta da un binder',
        description:
          'Svuota una tasca di un binder. Per sicurezza va indicato anche cardId, la carta che ci si aspetta nella tasca: se non coincide non si toglie niente. Nel binder COLLECTION ("Le mie carte") togliere una carta la segna come non posseduta anche negli altri binder.',
        inputSchema: z.object({
          binderId,
          page: pageNumber,
          slot: slotNumber,
          cardId: cardId.describe('Carta che deve trovarsi nella tasca'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      },
      (args) =>
        this.run('remove_card_from_binder', caller, async () => {
          const { binderType } = await this.binders.clearCard(
            caller.userId,
            args.binderId,
            { pageNumber: args.page, position: args.slot - 1 },
            args.cardId,
          );
          return {
            summary:
              `Tolta "${args.cardId}" da pagina ${args.page}, tasca ${args.slot}.` +
              (binderType === 'COLLECTION' ? ' Ora non risulta più posseduta.' : ''),
            data: { binderId: args.binderId, page: args.page, slot: args.slot, removed: args.cardId },
          };
        }),
    );

    server.registerTool(
      'update_card_in_slot',
      {
        title: 'Modifica una carta in una tasca',
        description:
          'Cambia quantità, condizione, lingua o variante della carta in una tasca, senza toglierla. Va indicato anche cardId, la carta che ci si aspetta nella tasca: se non coincide non cambia niente. Cambia solo i campi indicati; null toglie condizione, lingua o variante. quantity 0 segna la carta come non posseduta in tutti i binder (resta nella tasca come mancante).',
        inputSchema: z.object({
          binderId,
          page: pageNumber,
          slot: slotNumber,
          cardId: cardId.describe('Carta che deve trovarsi nella tasca'),
          quantity: z.number().int().min(0).max(99).optional().describe('Copie possedute; 0 = mancante'),
          condition: z.enum(CONDITIONS).nullable().optional().describe('Condizione: NM, EX, GD, LP, PL, PO (null la toglie)'),
          language: z.enum(LANGUAGES).nullable().optional().describe('Lingua della copia fisica (null la toglie)'),
          variant: z.enum(VARIANTS).nullable().optional().describe('Variante di stampa (null la toglie)'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      },
      (args) =>
        this.run('update_card_in_slot', caller, async () => {
          const changes = compactChanges({
            quantity: args.quantity,
            condition: args.condition,
            language: args.language,
            variant: args.variant,
          });
          if (Object.keys(changes).length === 0) {
            throw new ToolError('Indica almeno un campo da cambiare: quantity, condition, language o variant.');
          }
          const { previous, slot } = await this.binders.updateCardAt(
            caller.userId,
            args.binderId,
            { pageNumber: args.page, position: args.slot - 1 },
            args.cardId,
            changes,
          );
          const after = { quantity: slot.quantity, condition: slot.condition, language: slot.language, variant: slot.variant };
          const changed = (Object.keys(changes) as (keyof typeof after)[])
            .filter((key) => previous[key] !== after[key])
            .map((key) => `${key} ${previous[key] ?? '—'} → ${after[key] ?? '—'}`);
          return {
            summary: changed.length
              ? `${slot.card?.name ?? args.cardId} (pagina ${args.page}, tasca ${args.slot}): ${changed.join(', ')}.`
              : `${slot.card?.name ?? args.cardId} (pagina ${args.page}, tasca ${args.slot}) aveva già questi valori.`,
            data: { binderId: args.binderId, page: args.page, slot: args.slot, cardId: args.cardId, previous, current: after },
          };
        }),
    );

    server.registerTool(
      'add_to_wishlist',
      {
        title: 'Aggiungi a una wishlist',
        description:
          "Aggiunge una carta a una wishlist. Senza wishlistId usa la wishlist predefinita dell'utente (la crea se non c'è). Se la carta è già nella lista ne aggiorna solo priorità e nota, se indicate.",
        inputSchema: z.object({
          cardId,
          wishlistId: wishlistId.optional(),
          priority: z.enum(WISHLIST_PRIORITIES).optional().describe('Priorità: HIGH, MEDIUM (predefinita), LOW'),
          note: z.string().trim().max(500).optional().describe('Nota libera'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      (args) =>
        this.run('add_to_wishlist', caller, async () => {
          const card = await this.catalog.getCardDetail(args.cardId);
          if (!card) {
            throw new ToolError(`Carta "${args.cardId}" non trovata: cerca l'id con search_cards.`);
          }
          const wishlist = args.wishlistId
            ? { id: args.wishlistId }
            : await this.wishlists.ensureDefaultWishlist(caller.userId);
          const item = await this.wishlists.addItem(caller.userId, wishlist.id, {
            tcgdexCardId: card.id,
            priority: args.priority,
            note: args.note,
          });
          return {
            summary: `${card.name} (${card.set.name}) è nella wishlist, priorità ${item.priority}.`,
            data: compact({
              wishlistId: wishlist.id,
              card: cardSummary(card, card.id),
              priority: item.priority,
              note: item.note,
            }),
          };
        }),
    );

    server.registerTool(
      'tag_card',
      {
        title: 'Aggiungi un tag personale',
        description:
          'Aggiunge un tag personale a una carta (es. "deck lugia", "da scambiare", "regalo"): poi la carta si trova con search_cards anche con quel tag. Se la carta ha già il tag non cambia nulla.',
        inputSchema: z.object({
          cardId,
          tag: z.string().trim().min(1).max(MAX_TAG_LENGTH).describe('Il tag, fino a 6 parole'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      (args) =>
        this.run('tag_card', caller, async () => {
          const card = await this.catalog.getCardDetail(args.cardId);
          if (!card) {
            throw new ToolError(`Carta "${args.cardId}" non trovata: cerca l'id con search_cards.`);
          }
          const tags = await this.cardTags.add(caller.userId, card.id, args.tag);
          return {
            summary: `${card.name} (${card.set.name}) ha il tag "${args.tag}".`,
            data: { card: cardSummary(card, card.id), personalTags: tags.map((tag) => tag.tag) },
          };
        }),
    );

    server.registerTool(
      'untag_card',
      {
        title: 'Togli un tag personale',
        description:
          'Toglie un solo tag personale da una sola carta: vanno indicati la carta e il tag. Gli altri tag e le altre carte con lo stesso tag non cambiano.',
        inputSchema: z.object({
          cardId,
          tag: z.string().trim().min(1).max(MAX_TAG_LENGTH).describe('Il tag da togliere, da get_card (personalTags)'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      },
      (args) =>
        this.run('untag_card', caller, async () => {
          const tags = await this.cardTags.remove(caller.userId, args.cardId, args.tag);
          return {
            summary: `Tolto il tag "${args.tag}" da "${args.cardId}".`,
            data: { cardId: args.cardId, personalTags: tags.map((tag) => tag.tag) },
          };
        }),
    );

    server.registerTool(
      'remove_from_wishlist',
      {
        title: 'Togli da una wishlist',
        description:
          'Toglie una sola carta da una wishlist: vanno indicati la wishlist e la carta. Le altre carte della lista non cambiano.',
        inputSchema: z.object({
          wishlistId,
          cardId: cardId.describe('Carta da togliere, da get_wishlist'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      },
      (args) =>
        this.run('remove_from_wishlist', caller, async () => {
          await this.wishlists.removeCard(caller.userId, args.wishlistId, args.cardId);
          return {
            summary: `Tolta "${args.cardId}" dalla wishlist.`,
            data: { wishlistId: args.wishlistId, removed: args.cardId },
          };
        }),
    );
  }

  /**
   * Esegue un tool: rate limit per utente, risposta con testo breve + JSON
   * (anche in structuredContent) ed errori leggibili dal modello, mai con lo
   * stack. Ogni richiesta è già nel log (McpAuthMiddleware): qui si aggiunge
   * il motivo degli errori.
   */
  private async run(tool: string, caller: McpCaller, body: () => Promise<ToolOutput>): Promise<CallToolResult> {
    try {
      await this.rateLimit.consume(RATE_LIMITS.mcpTools, caller.userId);
      const output = await body();
      return {
        content: [
          { type: 'text', text: `${output.summary}\n\n${JSON.stringify(output.data)}` },
          ...(output.extra ?? []),
        ],
        structuredContent: output.data,
      };
    } catch (error) {
      const message = this.errorMessage(error);
      this.logger.warn(`${tool} user=${caller.userId} grant=${caller.grantId}: ${message}`);
      return { content: [{ type: 'text', text: message }], isError: true };
    }
  }

  private errorMessage(error: unknown): string {
    if (error instanceof ToolError) return error.message;
    if (error instanceof HttpException) {
      const response = error.getResponse();
      const raw =
        typeof response === 'string'
          ? response
          : (response as { message?: string | string[] }).message ?? error.message;
      const message = Array.isArray(raw) ? raw.join('; ') : raw;
      const hint: Partial<Record<number, string>> = {
        [HttpStatus.NOT_FOUND]: ' Controlla gli id con list_binders, get_binder o search_cards.',
        [HttpStatus.CONFLICT]: ' Controlla lo stato attuale con get_binder.',
        [HttpStatus.TOO_MANY_REQUESTS]: '',
      };
      return `${message}.${hint[error.getStatus()] ?? ''}`.replace(/\.\./g, '.');
    }
    this.logger.error(`Errore interno in un tool MCP: ${error instanceof Error ? error.stack : String(error)}`);
    return 'Errore interno del server: riprova tra poco.';
  }

  /** Immagine piccola della carta, per i client che la mostrano al modello. */
  private async imageContent(url: string): Promise<ContentBlock[] | undefined> {
    const small = url.replace(/\/high\.(webp|png|jpg)$/, '/low.$1').replace(/_hires\.png$/, '.png');
    try {
      const res = await fetch(small, { signal: AbortSignal.timeout(5000) });
      const mimeType = res.headers.get('content-type')?.split(';')[0] ?? '';
      if (!res.ok || !mimeType.startsWith('image/')) return undefined;
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length > 1_500_000) return undefined;
      return [{ type: 'image', data: bytes.toString('base64'), mimeType }];
    } catch {
      return undefined;
    }
  }
}
