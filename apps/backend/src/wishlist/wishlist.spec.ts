import { compareMarketItems, marketPrice } from './wishlist.service';

const item = (
  priority: 'HIGH' | 'MEDIUM' | 'LOW',
  position: number,
  createdAt = '2026-12-01T10:00:00Z',
) => ({ priority, position, createdAt: new Date(createdAt) });

describe('lista da fiera', () => {
  it('ordina per priorità, poi per ordine manuale, poi le più recenti', () => {
    const items = [
      item('LOW', 0),
      item('MEDIUM', 2),
      item('HIGH', 1),
      item('MEDIUM', 0, '2026-12-01T10:00:00Z'),
      item('MEDIUM', 0, '2026-12-05T10:00:00Z'),
      item('HIGH', 0),
    ];
    const sorted = [...items].sort(compareMarketItems);
    expect(sorted.map((i) => `${i.priority}:${i.position}:${i.createdAt.getUTCDate()}`)).toEqual([
      'HIGH:0:1',
      'HIGH:1:1',
      'MEDIUM:0:5',
      'MEDIUM:0:1',
      'MEDIUM:2:1',
      'LOW:0:1',
    ]);
  });

  it('usa la tendenza Cardmarket, e la foil se manca la base', () => {
    const base = { id: 'x', name: 'X', setName: 'S', localId: '1', image: null };
    expect(marketPrice({ ...base, trend: 4.5, trendFoil: 9 })).toBe(4.5);
    expect(marketPrice({ ...base, trend: null, trendFoil: 9 })).toBe(9);
    expect(marketPrice({ ...base, trend: null, trendFoil: null })).toBeNull();
    expect(marketPrice(undefined)).toBeNull();
  });
});
