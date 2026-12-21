import { NotFoundException } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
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
    return { controller: new CatalogController(service as unknown as TcgdexService), service };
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
