import { NotFoundException } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import type { CardTagsService } from './card-tags.service';
import type { TcgdexService } from './tcgdex.service';

describe('CatalogController.getCard', () => {
  const card = {
    id: 'zh-cn:CBB1C-0107',
    name: '新叶喵',
    image: null,
    rarity: '★★',
    hp: null,
    types: [],
    set: { id: 'CBB1C', name: '宝石包 VOL.1' },
  };

  function controller(found: typeof card | null, excluded = false) {
    const service = {
      getCardDetail: jest.fn().mockResolvedValue(found),
      isExcludedCard: jest.fn().mockResolvedValue(excluded),
    };
    return {
      controller: new CatalogController(service as unknown as TcgdexService, {} as CardTagsService),
      service,
    };
  }

  it('restituisce il dettaglio della carta', async () => {
    const { controller: c, service } = controller(card);
    await expect(c.getCard('zh-cn:CBB1C-0107')).resolves.toEqual(card);
    expect(service.getCardDetail).toHaveBeenCalledWith('zh-cn:CBB1C-0107');
  });

  it('404 se la carta non esiste', async () => {
    const { controller: c } = controller(null);
    await expect(c.getCard('sv01-999')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('404 per le carte escluse dal catalogo (Pocket)', async () => {
    const { controller: c, service } = controller(card, true);
    await expect(c.getCard('A1-001')).rejects.toBeInstanceOf(NotFoundException);
    expect(service.getCardDetail).not.toHaveBeenCalled();
  });
});

describe('CatalogController.searchCards', () => {
  function setup() {
    const service = { searchCards: jest.fn().mockResolvedValue({ items: [] }) };
    const personal = new Map([['deck lugia', new Set(['sv03.5-025'])]]);
    const cardTags = { searchMap: jest.fn().mockResolvedValue(personal) };
    const controller = new CatalogController(
      service as unknown as TcgdexService,
      cardTags as unknown as CardTagsService,
    );
    return { controller, service, cardTags, personal };
  }

  it("con una sessione usa i tag personali dell'utente", async () => {
    const { controller, service, cardTags, personal } = setup();
    await controller.searchCards({ q: 'deck lugia' }, { id: 'u1' } as never);
    expect(cardTags.searchMap).toHaveBeenCalledWith('u1');
    expect(service.searchCards).toHaveBeenCalledWith('deck lugia', 20, 1, undefined, {
      sort: undefined,
      setIds: undefined,
      personal,
    });
  });

  it('senza sessione cerca solo con i tag automatici', async () => {
    const { controller, service, cardTags } = setup();
    await controller.searchCards({ q: 'pikachu kanda' }, null);
    expect(cardTags.searchMap).not.toHaveBeenCalled();
    expect(service.searchCards.mock.calls[0][4].personal).toBeUndefined();
  });
});

describe('CatalogController.getCardTags', () => {
  it('404 per le carte che non sono nel catalogo', async () => {
    const service = { isExcludedCard: jest.fn().mockResolvedValue(false), getCardTags: jest.fn().mockResolvedValue(null) };
    const controller = new CatalogController(service as unknown as TcgdexService, {} as CardTagsService);
    await expect(controller.getCardTags('sv01-999')).rejects.toBeInstanceOf(NotFoundException);
  });
});
