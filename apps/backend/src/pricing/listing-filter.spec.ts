import { collectorNumber, matchesCard, summarizeListings } from './listing-filter';

const charizard = { name: 'Charizard', localId: '4', officialCount: 102, setName: 'Base Set' };
const listing = (title: string, price: number) => ({ title, price, url: 'https://ebay.it/itm/1' });

describe('collectorNumber', () => {
  it('allinea gli zeri iniziali al numero del set', () => {
    expect(collectorNumber(charizard)).toBe('4/102');
    expect(collectorNumber({ ...charizard, localId: '025', officialCount: 91 })).toBe('025/091');
  });

  it('lascia invariati i numeri non numerici', () => {
    expect(collectorNumber({ ...charizard, localId: 'TG12' })).toBe('TG12');
  });
});

describe('matchesCard', () => {
  it('accetta la carta sciolta con il suo numero', () => {
    expect(matchesCard('Charizard 4/102 Set Base Holo ITA', charizard)).toBe(true);
    expect(matchesCard('Charizard 004/102 Base Set', charizard)).toBe(true);
  });

  it('scarta gradate, proxy, lotti e ristampe', () => {
    expect(matchesCard('Charizard Holo 4/102 PSA 9', charizard)).toBe(false);
    expect(matchesCard('Charizard 4/102 PROXY', charizard)).toBe(false);
    expect(matchesCard('Lotto carte Charizard 4/102', charizard)).toBe(false);
    expect(matchesCard('Charizard 4/102 Celebrations', charizard)).toBe(false);
  });

  it('scarta numeri diversi', () => {
    expect(matchesCard('Charizard 14/102', charizard)).toBe(false);
    expect(matchesCard('Charizard 4/130', charizard)).toBe(false);
    expect(matchesCard('Charizard Holo', charizard)).toBe(false);
  });
});

describe('summarizeListings', () => {
  it('calcola la mediana ed esclude i prezzi anomali', () => {
    const result = summarizeListings(
      [1, 300, 350, 400, 5000].map((price) => listing('Charizard 4/102', price)),
      charizard,
    );
    expect(result).toMatchObject({ count: 3, median: 350, low: 300, high: 400 });
  });

  it('restituisce null senza inserzioni adatte', () => {
    expect(summarizeListings([listing('Pikachu 58/102', 5)], charizard)).toBeNull();
  });
});
