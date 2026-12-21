import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { TcgdexService } from '../src/catalog/tcgdex.service';
import type { FeaturedCardDto } from '../src/catalog/catalog.types';
import { MarketService } from '../src/pricing/market.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { McpGrantsService } from '../src/mcp/mcp-grants.service';
import { OAuthService } from '../src/mcp/oauth.service';

/**
 * Server MCP end-to-end: HTTP vero (Nest + middleware + SDK MCP), Postgres e
 * Redis veri, catalogo finto per non dipendere da TCGdex. Un test per tool,
 * più autenticazione, scope, isolamento tra utenti e flusso OAuth.
 */

const SET = { id: 'sv03.5', name: '151' };
const CARDS: FeaturedCardDto[] = [
  ['001', 'Bulbasaur', 'Grass'],
  ['004', 'Charmander', 'Fire'],
  ['006', 'Charizard ex', 'Fire'],
  ['025', 'Pikachu', 'Lightning'],
].map(([n, name, type]) => ({
  id: `sv03.5-${n}`,
  name,
  image: `https://assets.tcgdex.net/en/sv/sv03.5/${n}/high.webp`,
  rarity: 'Common',
  hp: 60,
  types: [type],
  set: SET,
}));

// Un'espansione del catalogo giapponese: id con prefisso, nome originale e inglese.
const JA_SET = { id: 'SV2a', name: 'ポケモンカード151', nameEn: 'Pokémon Card 151' };
const JA_CARDS: FeaturedCardDto[] = [
  ['001', 'フシギダネ', 'Bulbasaur'],
  ['025', 'ピカチュウ', 'Pikachu'],
].map(([n, name, nameEn]) => ({
  id: `ja:SV2a-${n}`,
  name,
  nameEn,
  image: `https://assets.tcgdex.net/ja/SV/SV2a/${n}/high.webp`,
  rarity: '',
  hp: null,
  types: [],
  set: JA_SET,
}));

const fakeCatalog: Partial<Record<keyof TcgdexService, unknown>> = {
  getCardDetail: async (id: string) => [...CARDS, ...JA_CARDS].find((c) => c.id === id) ?? null,
  getExpansionDetail: async (id: string, lang: string) => {
    if (id !== JA_SET.id || lang !== 'ja') throw new Error('Espansione non trovata');
    return { ...JA_SET, logo: null, cards: JA_CARDS };
  },
  isExcludedCard: async () => false,
  getExpansionSummary: async (id: string) => {
    const [set, cards] = id === SET.id ? [SET, CARDS] : id === `ja:${JA_SET.id}` ? [JA_SET, JA_CARDS] : [null, []];
    return set
      ? { id: set.id, name: set.name, logo: null, cards: cards.map((c) => ({ id: c.id, localId: c.id.split('-')[1], name: c.name })) }
      : null;
  },
  getIllustratorCards: async () => null,
  getCardTags: async (id: string) =>
    CARDS.some((c) => c.id === id) ? [{ key: 'illus:Mitsuhiro Arita', label: 'Mitsuhiro Arita', group: 'illustrator', query: 'Mitsuhiro Arita' }] : null,
  // I tag personali passati dal tool: una query uguale a un tag trova le sue carte.
  searchCards: async (
    query: string,
    limit: number,
    page: number,
    _lang?: string,
    options: { personal?: Map<string, Set<string>> } = {},
  ) => {
    const tagged = options.personal?.get(query.toLowerCase());
    const hits = CARDS.filter((c) => tagged?.has(c.id) || c.name.toLowerCase().includes(query.toLowerCase()));
    return { items: hits.slice((page - 1) * limit, page * limit), page, hasMore: false, total: hits.length };
  },
  searchCardsByAttributes: async (filters: { type?: string }, _limit: number, page: number) => ({
    items: CARDS.filter((c) => !filters.type || c.types.includes(filters.type)),
    page,
    hasMore: false,
  }),
  listExpansions: async (_limit: number, _cursor: string | undefined, _query: string | undefined, lang: string) => ({
    items: [
      {
        ...(lang === 'ja' ? JA_SET : SET),
        logo: null,
        releaseDate: '2023-09-22',
        cardCount: { total: 207, official: 165 },
        serie: { id: 'sv', name: 'Scarlet & Violet' },
      },
    ],
    nextCursor: null,
    total: 1,
  }),
};

/** Il messaggio JSON-RPC della risposta, che arrivi come JSON o come SSE. */
function message(res: request.Response): { result?: any; error?: { message: string } } {
  if (res.body?.jsonrpc) return res.body;
  const data = res.text?.split('\n').find((line) => line.startsWith('data:'));
  return data ? JSON.parse(data.slice(5)) : {};
}

type ToolResult = {
  isError?: boolean;
  content: { type: string; text?: string }[];
  structuredContent?: Record<string, any>;
};

describe('Server MCP (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let grants: McpGrantsService;
  const userIds: string[] = [];
  const clientIds: string[] = [];
  let writeToken: string;
  let readToken: string;
  let binderId: string;
  let checklistId: string;
  let wishlistId: string;

  const rpc = (token: string | null, method: string, params: Record<string, unknown> = {}) => {
    const req = request(app.getHttpServer())
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .set('MCP-Protocol-Version', '2025-06-18');
    if (token) req.set('Authorization', `Bearer ${token}`);
    return req.send({ jsonrpc: '2.0', id: 1, method, params });
  };

  const call = async (token: string, name: string, args: Record<string, unknown> = {}) => {
    const res = await rpc(token, 'tools/call', { name, arguments: args });
    const { result } = message(res);
    if (res.status !== 200 || !result) {
      throw new Error(`Risposta inattesa: ${res.status} ${res.text}`);
    }
    return result as ToolResult;
  };

  const createUser = async () => {
    const tag = randomBytes(6).toString('hex');
    const user = await prisma.user.create({
      data: { email: `mcp-e2e-${tag}@example.com`, username: `mcp_e2e_${tag}` },
    });
    userIds.push(user.id);
    return user.id;
  };

  beforeAll(async () => {
    process.env.PUBLIC_API_URL = 'http://mcp.test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TcgdexService)
      .useValue(fakeCatalog)
      .overrideProvider(MarketService)
      .useValue({ getCard: async () => null, getCards: async () => new Map() })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    grants = app.get(McpGrantsService);

    const userId = await createUser();
    writeToken = (
      await grants.createPersonalToken(userId, {
        name: 'e2e',
        scopes: ['binder:read', 'binder:write'],
        expiresInDays: 30,
      })
    ).token;
    readToken = (
      await grants.createPersonalToken(userId, { name: 'e2e read', scopes: ['binder:read'], expiresInDays: 30 })
    ).token;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.mcpClient.deleteMany({ where: { id: { in: clientIds } } });
    await app.close();
  });

  describe('autenticazione', () => {
    it('senza token risponde 401 con i metadati OAuth', async () => {
      const res = await rpc(null, 'tools/list');
      expect(res.status).toBe(401);
      expect(res.headers['www-authenticate']).toContain(
        'resource_metadata="http://mcp.test/.well-known/oauth-protected-resource/mcp"',
      );
    });

    it('rifiuta un Origin estraneo', async () => {
      const res = await rpc(writeToken, 'tools/list').set('Origin', 'https://evil.example');
      expect(res.status).toBe(403);
    });

    it('pubblica i metadati della risorsa e dell’Authorization Server', async () => {
      const resource = await request(app.getHttpServer()).get('/.well-known/oauth-protected-resource/mcp');
      expect(resource.body).toMatchObject({
        resource: 'http://mcp.test/mcp',
        authorization_servers: ['http://mcp.test'],
      });
      const server = await request(app.getHttpServer()).get('/.well-known/oauth-authorization-server');
      expect(server.body.code_challenge_methods_supported).toEqual(['S256']);
    });

    it('un token di sola lettura non vede i tool di scrittura', async () => {
      const res = await rpc(readToken, 'tools/list');
      const names = message(res).result.tools.map((t: { name: string }) => t.name);
      expect(names).toContain('list_binders');
      expect(names).not.toContain('create_binder');
    });

    it('annota ogni tool come lettura o scrittura', async () => {
      const res = await rpc(writeToken, 'tools/list');
      const tools = Object.fromEntries(
        message(res).result.tools.map((t: { name: string; annotations: object }) => [t.name, t.annotations]),
      );
      expect(Object.keys(tools)).toHaveLength(19);
      expect(tools.list_binders).toMatchObject({ readOnlyHint: true });
      expect(tools.remove_card_from_binder).toMatchObject({ readOnlyHint: false, destructiveHint: true });
      expect(tools.add_card_to_binder).toMatchObject({ readOnlyHint: false, destructiveHint: false });
      for (const name of ['get_missing_cards', 'find_in_collection', 'list_wishlists', 'get_wishlist']) {
        expect(tools[name]).toMatchObject({ readOnlyHint: true });
      }
      expect(tools.update_card_in_slot).toMatchObject({ readOnlyHint: false, destructiveHint: true });
      expect(tools.add_to_wishlist).toMatchObject({ readOnlyHint: false, destructiveHint: false });
      expect(tools.remove_from_wishlist).toMatchObject({ readOnlyHint: false, destructiveHint: true });
      expect(tools.tag_card).toMatchObject({ readOnlyHint: false, destructiveHint: false });
      expect(tools.untag_card).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    });
  });

  describe('tool', () => {
    it('create_binder', async () => {
      const result = await call(writeToken, 'create_binder', { name: 'E2E', type: 'FREE', rows: 2, cols: 2 });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({ name: 'E2E', type: 'FREE', grid: '2x2', totalPages: 1 });
      binderId = result.structuredContent!.id;

      const invalid = await call(writeToken, 'create_binder', { name: 'X', type: 'EXPANSION' });
      expect(invalid.isError).toBe(true);
      expect(invalid.content[0].text).toContain('search_expansions');
    });

    it('add_card_to_binder', async () => {
      const first = await call(writeToken, 'add_card_to_binder', { binderId, cardId: 'sv03.5-006', condition: 'NM' });
      expect(first.structuredContent).toMatchObject({ page: 1, slot: 1, placement: 'empty', quantity: 1 });

      const placed = await call(writeToken, 'add_card_to_binder', {
        binderId,
        cardId: 'sv03.5-025',
        page: 1,
        slot: 4,
        quantity: 2,
      });
      expect(placed.structuredContent).toMatchObject({ slot: 4, quantity: 2, placement: 'position' });

      const occupied = await call(writeToken, 'add_card_to_binder', { binderId, cardId: 'sv03.5-001', page: 1, slot: 4 });
      expect(occupied.isError).toBe(true);
      expect(occupied.content[0].text).toContain('contiene già');

      await call(writeToken, 'add_card_to_binder', { binderId, cardId: 'sv03.5-001' });
      await call(writeToken, 'add_card_to_binder', { binderId, cardId: 'sv03.5-004' });
      const unknown = await call(writeToken, 'add_card_to_binder', { binderId, cardId: 'sv03.5-005' });
      expect(unknown.isError).toBe(true);
      expect(unknown.content[0].text).toContain('non trovata');
      const full = await call(writeToken, 'add_card_to_binder', { binderId, cardId: 'sv03.5-025' });
      expect(full.structuredContent).toMatchObject({ placement: 'checklist', quantity: 2 });
    });

    it('get_binder', async () => {
      const result = await call(readToken, 'get_binder', { binderId });
      expect(result.structuredContent).toMatchObject({ page: 1, emptySlots: [], nextPage: null });
      expect(result.structuredContent!.slots.map((s: { slot: number; card: { id: string } }) => [s.slot, s.card.id])).toEqual([
        [1, 'sv03.5-006'],
        [2, 'sv03.5-001'],
        [3, 'sv03.5-004'],
        [4, 'sv03.5-025'],
      ]);
    });

    it('move_card', async () => {
      const refused = await call(writeToken, 'move_card', {
        binderId,
        from: { page: 1, slot: 1 },
        to: { page: 1, slot: 4 },
      });
      expect(refused.isError).toBe(true);
      expect(refused.content[0].text).toContain('swap');

      const swapped = await call(writeToken, 'move_card', {
        binderId,
        from: { page: 1, slot: 1 },
        to: { page: 1, slot: 4 },
        swap: true,
      });
      expect(swapped.structuredContent).toMatchObject({ moved: 'sv03.5-006', swappedWith: 'sv03.5-025' });
      const after = await call(readToken, 'get_binder', { binderId });
      const slot4 = after.structuredContent!.slots.find((s: { slot: number }) => s.slot === 4);
      expect(slot4).toMatchObject({ card: { id: 'sv03.5-006' }, condition: 'NM' });
    });

    it('remove_card_from_binder', async () => {
      const mismatch = await call(writeToken, 'remove_card_from_binder', {
        binderId,
        page: 1,
        slot: 1,
        cardId: 'sv03.5-006',
      });
      expect(mismatch.isError).toBe(true);

      const removed = await call(writeToken, 'remove_card_from_binder', {
        binderId,
        page: 1,
        slot: 1,
        cardId: 'sv03.5-025',
      });
      expect(removed.isError).toBeFalsy();
      const after = await call(readToken, 'get_binder', { binderId });
      expect(after.structuredContent!.emptySlots).toEqual([1]);
    });

    it('list_binders', async () => {
      const result = await call(readToken, 'list_binders', { limit: 1 });
      expect(result.structuredContent!.items).toHaveLength(1);
      expect(result.structuredContent!.total).toBeGreaterThanOrEqual(1);
      const names = (await call(readToken, 'list_binders')).structuredContent!.items.map((b: { name: string }) => b.name);
      expect(names).toContain('E2E');
    });

    it('search_cards', async () => {
      const byName = await call(readToken, 'search_cards', { query: 'char' });
      expect(byName.structuredContent!.items.map((c: { id: string }) => c.id)).toEqual(['sv03.5-004', 'sv03.5-006']);
      const byType = await call(readToken, 'search_cards', { type: 'Lightning' });
      expect(byType.structuredContent!.items.map((c: { id: string }) => c.id)).toEqual(['sv03.5-025']);
      const empty = await call(readToken, 'search_cards', {});
      expect(empty.isError).toBe(true);
    });

    it('search_expansions', async () => {
      const result = await call(readToken, 'search_expansions', { query: '151' });
      expect(result.structuredContent!.items[0]).toMatchObject({ id: 'sv03.5', name: '151', cards: 207 });
    });

    it('cataloghi giapponese e cinesi', async () => {
      const sets = await call(readToken, 'search_expansions', { query: '151', language: 'ja' });
      expect(sets.structuredContent!.items[0]).toMatchObject({ id: 'ja:SV2a', nameEn: 'Pokémon Card 151' });

      const bySet = await call(readToken, 'search_cards', { setId: 'ja:SV2a' });
      expect(bySet.structuredContent!.items).toMatchObject([
        { id: 'ja:SV2a-001', name: 'フシギダネ', nameEn: 'Bulbasaur' },
        { id: 'ja:SV2a-025', name: 'ピカチュウ', nameEn: 'Pikachu' },
      ]);
      const paged = await call(readToken, 'search_cards', { setId: 'SV2a', language: 'ja', limit: 1 });
      expect(paged.structuredContent).toMatchObject({ items: [{ id: 'ja:SV2a-001' }], hasMore: true, total: 2 });

      const byType = await call(readToken, 'search_cards', { type: 'Fire', language: 'ja' });
      expect(byType.isError).toBe(true);
      expect(byType.content[0].text).toContain('en e it');
      expect((await call(readToken, 'search_cards', { setId: 'ja:SV2a', language: 'zh-tw' })).isError).toBe(true);

      for (const args of [{ setId: 'ja:SV2a' }, { setId: 'SV2a', language: 'ja' }]) {
        const missing = await call(readToken, 'get_missing_cards', args);
        expect(missing.structuredContent).toMatchObject({
          setId: 'ja:SV2a',
          total: 2,
          owned: 0,
          items: [{ id: 'ja:SV2a-001', number: '001', nameEn: 'Bulbasaur' }, { id: 'ja:SV2a-025' }],
        });
      }

      const card = await call(readToken, 'get_card', { cardId: 'ja:SV2a-025' });
      expect(card.structuredContent!.card).toMatchObject({ id: 'ja:SV2a-025', nameEn: 'Pikachu', catalog: 'ja' });
    });

    it('get_card', async () => {
      const result = await call(readToken, 'get_card', { cardId: 'sv03.5-001' });
      expect(result.structuredContent).toMatchObject({
        card: { id: 'sv03.5-001', name: 'Bulbasaur', types: ['Grass'] },
        owned: true,
      });
      const missing = await call(readToken, 'get_card', { cardId: 'sv03.5-999' });
      expect(missing.isError).toBe(true);
    });

    it('get_collection_stats', async () => {
      const result = await call(readToken, 'get_collection_stats');
      expect(result.structuredContent!.totals).toMatchObject({ uniqueCards: 4, expansions: 1 });
      expect(result.structuredContent!.sets[0]).toMatchObject({ setId: 'sv03.5', owned: 4, total: 4, completion: 1 });
    });

    it('update_card_in_slot', async () => {
      const at = { binderId, page: 1, slot: 4, cardId: 'sv03.5-006' };
      const updated = await call(writeToken, 'update_card_in_slot', { ...at, condition: 'EX', variant: 'holo' });
      expect(updated.structuredContent).toMatchObject({
        previous: { condition: 'NM', variant: null },
        current: { quantity: 1, condition: 'EX', variant: 'holo' },
      });
      expect(updated.content[0].text).toContain('condition NM → EX');

      const cleared = await call(writeToken, 'update_card_in_slot', { ...at, variant: null });
      expect(cleared.structuredContent!.current).toMatchObject({ condition: 'EX', variant: null });

      const mismatch = await call(writeToken, 'update_card_in_slot', { ...at, cardId: 'sv03.5-001', quantity: 3 });
      expect(mismatch.isError).toBe(true);
      expect(mismatch.content[0].text).toContain('contiene "sv03.5-006"');
      const nothing = await call(writeToken, 'update_card_in_slot', at);
      expect(nothing.isError).toBe(true);
      expect(nothing.content[0].text).toContain('almeno un campo');
    });

    it('get_missing_cards', async () => {
      const created = await call(writeToken, 'create_binder', { name: 'E2E 151', type: 'EXPANSION', expansionIds: ['sv03.5'] });
      checklistId = created.structuredContent!.id;
      const complete = await call(readToken, 'get_missing_cards', { binderId: checklistId });
      expect(complete.structuredContent).toMatchObject({ total: 4, owned: 4, missing: 0, items: [] });

      // Pikachu segnata mancante nel checklist: non è più posseduta da nessuna parte.
      const marked = await call(writeToken, 'update_card_in_slot', {
        binderId: checklistId,
        page: 1,
        slot: 4,
        cardId: 'sv03.5-025',
        quantity: 0,
      });
      expect(marked.isError).toBeFalsy();

      const byBinder = await call(readToken, 'get_missing_cards', { binderId: checklistId });
      expect(byBinder.structuredContent).toMatchObject({
        missing: 1,
        items: [{ id: 'sv03.5-025', number: '025', name: 'Pikachu', page: 1, slot: 4 }],
      });
      const bySet = await call(readToken, 'get_missing_cards', { setId: 'sv03.5', limit: 1 });
      expect(bySet.structuredContent).toMatchObject({
        set: '151',
        total: 4,
        owned: 3,
        items: [{ id: 'sv03.5-025', number: '025', name: 'Pikachu' }],
        nextCursor: null,
      });

      for (const args of [{ binderId }, {}, { binderId: checklistId, setId: 'sv03.5' }, { setId: 'xx' }]) {
        expect((await call(readToken, 'get_missing_cards', args)).isError).toBe(true);
      }
    });

    it('find_in_collection', async () => {
      const byName = await call(readToken, 'find_in_collection', { query: 'charizard' });
      expect(byName.structuredContent!.total).toBe(1);
      const [found] = byName.structuredContent!.items;
      expect(found.card).toMatchObject({ id: 'sv03.5-006', name: 'Charizard ex' });
      expect(found.locations).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ binder: 'E2E', page: 1, slot: 4, quantity: 1, condition: 'EX' }),
          expect.objectContaining({ binder: 'E2E 151', page: 1, slot: 3 }),
          expect.objectContaining({ binderType: 'COLLECTION' }),
        ]),
      );

      const withSet = await call(readToken, 'find_in_collection', { query: 'BULBASAUR 151' });
      expect(withSet.structuredContent!.items[0].card.id).toBe('sv03.5-001');
      const notOwned = await call(readToken, 'find_in_collection', { cardId: 'sv03.5-025' });
      expect(notOwned.structuredContent).toMatchObject({ total: 0, items: [] });
      expect(notOwned.content[0].text).toContain('Nessuna carta posseduta');
      expect((await call(readToken, 'find_in_collection', {})).isError).toBe(true);
    });

    it('add_to_wishlist', async () => {
      const added = await call(writeToken, 'add_to_wishlist', { cardId: 'sv03.5-025', priority: 'HIGH', note: 'per il 151' });
      expect(added.structuredContent).toMatchObject({ card: { id: 'sv03.5-025' }, priority: 'HIGH', note: 'per il 151' });
      wishlistId = added.structuredContent!.wishlistId;

      const second = await call(writeToken, 'add_to_wishlist', { cardId: 'sv03.5-001', wishlistId });
      expect(second.structuredContent).toMatchObject({ wishlistId, priority: 'MEDIUM' });
      const again = await call(writeToken, 'add_to_wishlist', { cardId: 'sv03.5-025' });
      expect(again.structuredContent).toMatchObject({ wishlistId, priority: 'HIGH' });

      const unknown = await call(writeToken, 'add_to_wishlist', { cardId: 'sv03.5-999' });
      expect(unknown.isError).toBe(true);
      expect(unknown.content[0].text).toContain('search_cards');
    });

    it('list_wishlists', async () => {
      const result = await call(readToken, 'list_wishlists');
      expect(result.structuredContent!.items).toEqual([{ id: wishlistId, name: 'Wishlist', type: 'STANDARD', cards: 2 }]);
    });

    it('get_wishlist', async () => {
      const result = await call(readToken, 'get_wishlist', { wishlistId });
      expect(result.structuredContent).toMatchObject({ wishlist: { id: wishlistId, type: 'STANDARD' }, total: 2 });
      const byId = Object.fromEntries(
        result.structuredContent!.items.map((i: { card: { id: string } }) => [i.card.id, i]),
      );
      expect(byId['sv03.5-025']).toMatchObject({ priority: 'HIGH', note: 'per il 151', owned: false });
      expect(byId['sv03.5-001']).toMatchObject({ owned: true });
      expect(JSON.stringify(result.structuredContent)).not.toMatch(/price|purchase/i);
      expect(result.content[0].text).toContain('1 già possedute');
    });

    it('remove_from_wishlist', async () => {
      const removed = await call(writeToken, 'remove_from_wishlist', { wishlistId, cardId: 'sv03.5-025' });
      expect(removed.isError).toBeFalsy();
      const after = await call(readToken, 'get_wishlist', { wishlistId });
      expect(after.structuredContent!.items.map((i: { card: { id: string } }) => i.card.id)).toEqual(['sv03.5-001']);

      const twice = await call(writeToken, 'remove_from_wishlist', { wishlistId, cardId: 'sv03.5-025' });
      expect(twice.isError).toBe(true);
      expect(twice.content[0].text).toContain('non è in questa wishlist');
      const noCard = await call(writeToken, 'remove_from_wishlist', { wishlistId });
      expect(noCard.isError).toBe(true);
    });
  });

  describe('tag personali', () => {
    it('tag_card, ricerca per tag, get_card e untag_card', async () => {
      const tagged = await call(writeToken, 'tag_card', { cardId: 'sv03.5-001', tag: 'Deck erba' });
      expect(tagged.isError).toBeFalsy();
      expect(tagged.structuredContent!.personalTags).toEqual(['Deck erba']);
      // Lo stesso tag scritto diversamente non si ripete.
      const again = await call(writeToken, 'tag_card', { cardId: 'sv03.5-001', tag: 'deck  ERBA' });
      expect(again.structuredContent!.personalTags).toEqual(['Deck erba']);

      const found = await call(readToken, 'search_cards', { query: 'deck erba' });
      expect(found.structuredContent!.items.map((c: { id: string }) => c.id)).toEqual(['sv03.5-001']);

      const card = await call(readToken, 'get_card', { cardId: 'sv03.5-001' });
      expect(card.structuredContent).toMatchObject({
        personalTags: ['Deck erba'],
        tags: [{ label: 'Mitsuhiro Arita', group: 'illustrator', query: 'Mitsuhiro Arita' }],
      });

      const missing = await call(writeToken, 'tag_card', { cardId: 'sv03.5-999', tag: 'x' });
      expect(missing.isError).toBe(true);

      const removed = await call(writeToken, 'untag_card', { cardId: 'sv03.5-001', tag: 'deck erba' });
      expect(removed.structuredContent!.personalTags).toEqual([]);
      const gone = await call(readToken, 'search_cards', { query: 'deck erba' });
      expect(gone.structuredContent!.items).toEqual([]);
    });

    it('i tag di un utente non valgono per gli altri', async () => {
      await call(writeToken, 'tag_card', { cardId: 'sv03.5-004', tag: 'segreto' });
      const otherId = await createUser();
      const { token } = await grants.createPersonalToken(otherId, {
        name: 'altro-tag',
        scopes: ['binder:write'],
        expiresInDays: 30,
      });
      expect((await call(token, 'search_cards', { query: 'segreto' })).structuredContent!.items).toEqual([]);
      expect((await call(token, 'get_card', { cardId: 'sv03.5-004' })).structuredContent!.personalTags).toEqual([]);
      // Togliere un tag altrui non ha effetto.
      await call(token, 'untag_card', { cardId: 'sv03.5-004', tag: 'segreto' });
      expect((await call(readToken, 'get_card', { cardId: 'sv03.5-004' })).structuredContent!.personalTags).toEqual([
        'segreto',
      ]);
    });
  });

  describe('sicurezza', () => {
    it('un altro utente non vede né modifica i binder altrui', async () => {
      const otherId = await createUser();
      const { token } = await grants.createPersonalToken(otherId, {
        name: 'altro',
        scopes: ['binder:write'],
        expiresInDays: 30,
      });
      for (const [name, args] of [
        ['get_binder', { binderId }],
        ['add_card_to_binder', { binderId, cardId: 'sv03.5-001' }],
        ['move_card', { binderId, from: { page: 1, slot: 2 }, to: { page: 1, slot: 1 } }],
        ['remove_card_from_binder', { binderId, page: 1, slot: 2, cardId: 'sv03.5-001' }],
        ['update_card_in_slot', { binderId, page: 1, slot: 2, cardId: 'sv03.5-001', quantity: 5 }],
        ['get_missing_cards', { binderId: checklistId }],
      ] as const) {
        const result = await call(token, name, args);
        expect(result.isError).toBe(true);
        expect(result.content[0].text).toContain('Binder non trovato');
      }
      for (const [name, args] of [
        ['get_wishlist', { wishlistId }],
        ['add_to_wishlist', { wishlistId, cardId: 'sv03.5-004' }],
        ['remove_from_wishlist', { wishlistId, cardId: 'sv03.5-001' }],
      ] as const) {
        const result = await call(token, name, args);
        expect(result.isError).toBe(true);
        expect(result.content[0].text).toContain('Wishlist non trovata');
      }
      expect((await call(token, 'list_binders')).structuredContent!.total).toBe(0);
      expect((await call(token, 'list_wishlists')).structuredContent!.items).toEqual([]);
      expect((await call(token, 'find_in_collection', { query: 'charizard' })).structuredContent!.total).toBe(0);
    });

    it('input non validi tornano come errori leggibili', async () => {
      const result = await call(writeToken, 'get_binder', { binderId, page: 0 });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/page/);
    });

    it('flusso OAuth: registrazione, consenso, PKCE, refresh e revoca', async () => {
      const http = () => request(app.getHttpServer());
      const redirectUri = 'https://claude.ai/api/mcp/auth_callback';
      const registered = await http()
        .post('/oauth/register')
        .send({ client_name: 'E2E client', redirect_uris: [redirectUri] })
        .expect(201);
      clientIds.push(registered.body.client_id);

      const verifier = randomBytes(32).toString('base64url');
      const authorize = await http()
        .get('/oauth/authorize')
        .query({
          response_type: 'code',
          client_id: registered.body.client_id,
          redirect_uri: redirectUri,
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 'S256',
          state: 'abc',
          resource: 'http://mcp.test/mcp',
        })
        .expect(302);
      const requestId = new URL(authorize.headers.location).searchParams.get('request')!;

      const userId = userIds[0];
      const { redirectUrl } = await app.get(OAuthService).decide(userId, requestId, true, ['binder:read']);
      const code = new URL(redirectUrl).searchParams.get('code')!;

      const tokens = await http()
        .post('/oauth/token')
        .type('form')
        .send({
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          client_id: registered.body.client_id,
          redirect_uri: redirectUri,
          resource: 'http://mcp.test/mcp',
        })
        .expect(200);
      expect(tokens.body).toMatchObject({ token_type: 'Bearer', scope: 'binder:read' });
      expect((await call(tokens.body.access_token, 'list_binders')).isError).toBeFalsy();

      const refreshed = await http()
        .post('/oauth/token')
        .type('form')
        .send({ grant_type: 'refresh_token', refresh_token: tokens.body.refresh_token, client_id: registered.body.client_id })
        .expect(200);
      expect((await rpc(tokens.body.access_token, 'tools/list')).status).toBe(401);

      await http()
        .post('/oauth/revoke')
        .type('form')
        .send({ token: refreshed.body.refresh_token, client_id: registered.body.client_id })
        .expect(200);
      expect((await rpc(refreshed.body.access_token, 'tools/list')).status).toBe(401);
    });
  });
});
