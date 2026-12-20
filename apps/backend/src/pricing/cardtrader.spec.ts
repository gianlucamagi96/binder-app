import {
  candidateExpansions,
  filterListings,
  findBlueprint,
  indexBlueprints,
  normalizeSetName,
  toListings,
  type CardtraderExpansion,
  type CardtraderProduct,
} from './cardtrader';

const expansion = (id: number, name: string): CardtraderExpansion => ({
  id,
  game_id: 5,
  code: `c${id}`,
  name,
});

describe('normalizeSetName', () => {
  it('ignora accenti, punteggiatura e congiunzioni', () => {
    expect(normalizeSetName('HeartGold & SoulSilver')).toBe('heartgold soulsilver');
    expect(normalizeSetName('HeartGold SoulSilver')).toBe('heartgold soulsilver');
    expect(normalizeSetName('Pokémon GO')).toBe('pokemon go');
  });
});

describe('candidateExpansions', () => {
  const expansions = [
    expansion(1, 'Pokémon Card 151'),
    expansion(2, '151'),
    expansion(3, 'EX Ruby & Sapphire'),
    expansion(4, 'Brilliant Stars'),
    expansion(5, 'Dragon Frontiers'),
    expansion(6, 'Collect 151'),
  ];

  it('mette prima il nome identico', () => {
    expect(candidateExpansions('151', expansions).map((e) => e.id)).toEqual([2, 6, 1]);
  });

  it('trova i set con un prefisso o un sottoinsieme nel nome', () => {
    expect(candidateExpansions('Ruby & Sapphire', expansions).map((e) => e.id)).toEqual([3]);
    expect(candidateExpansions('Brilliant Stars Trainer Gallery', expansions).map((e) => e.id)).toEqual([4]);
  });

  it('confronta parole intere, non pezzi di parola', () => {
    expect(candidateExpansions('Dragon', expansions).map((e) => e.id)).toEqual([5]);
    expect(candidateExpansions('Drago', expansions)).toEqual([]);
  });
});

describe('indexBlueprints / findBlueprint', () => {
  const index = indexBlueprints([
    { id: 10, card_market_ids: [733746, 733747], tcg_player_id: 516566 },
    { id: 11, card_market_ids: null, tcg_player_id: 9 },
  ]);

  it('abbina per id Cardmarket, poi per TCGplayer', () => {
    expect(findBlueprint(index, { cardmarket: 733747, tcgplayer: null })).toBe(10);
    expect(findBlueprint(index, { cardmarket: 1, tcgplayer: 9 })).toBe(11);
    expect(findBlueprint(index, { cardmarket: null, tcgplayer: null })).toBeNull();
  });
});

describe('toListings / filterListings', () => {
  const product = (
    id: number,
    cents: number,
    props: Record<string, unknown> = {},
    extra: Partial<CardtraderProduct> = {},
  ): CardtraderProduct => ({
    id,
    quantity: 1,
    price: { cents, currency: 'EUR' },
    properties_hash: { condition: 'Near Mint', pokemon_language: 'it', ...props },
    user: { country_code: 'IT', can_sell_via_hub: true, user_type: 'normal' },
    ...extra,
  });

  const listings = toListings([
    product(1, 900),
    product(2, 250, { pokemon_language: 'en', condition: 'Slightly Played' }),
    product(3, 400, { pokemon_reverse: true }),
    product(4, 100, {}, { graded: true }),
    product(5, 120, { signed: true }),
    product(6, 0),
  ]);

  it('tiene solo inserzioni confrontabili, dalla più economica', () => {
    expect(listings.map((l) => l.id)).toEqual([2, 3, 1]);
    expect(listings[0]).toMatchObject({
      price: 2.5,
      currency: 'EUR',
      condition: 'Slightly Played',
      language: 'EN',
      zero: true,
      country: 'IT',
    });
  });

  it('filtra per lingua e variante', () => {
    expect(filterListings(listings, { language: 'IT' }).map((l) => l.id)).toEqual([3, 1]);
    expect(filterListings(listings, { variant: 'reverse' }).map((l) => l.id)).toEqual([3]);
    expect(filterListings(listings, { variant: 'holo' }).map((l) => l.id)).toEqual([2, 1]);
  });
});
