import {
  buildCardIndex,
  editDistance,
  nameTokens,
  normalizeNumber,
  normalizeText,
  searchCardIndex,
  type IndexedSet,
  type RawCard,
} from './card-search';

const sets: IndexedSet[] = [
  { id: 'base1', name: 'Base Set', releaseDate: '1999-01-09', official: 102, abbreviation: 'BS' },
  { id: 'sv03', name: 'Obsidian Flames', releaseDate: '2023-08-11', official: 197, abbreviation: 'OBF' },
  { id: 'sv03.5', name: '151', releaseDate: '2023-09-22', official: 165, abbreviation: 'MEW' },
  { id: 'swsh7', name: 'Evolving Skies', releaseDate: '2021-08-27', official: 203, abbreviation: 'EVS' },
  { id: 'A1', name: 'Genetic Apex', releaseDate: '2024-10-30', official: 226, abbreviation: null },
  { id: '30th', name: '30th Celebration', releaseDate: '2026-09-16', official: 128, abbreviation: null },
];

const raw: RawCard[] = [
  { id: 'base1-4', localId: '4', name: 'Charizard', image: 'img/base1/4' },
  { id: 'base1-58', localId: '58', name: 'Pikachu', image: 'img/base1/58' },
  { id: 'sv03-125', localId: '125', name: 'Charizard ex', image: 'img/sv03/125' },
  { id: 'sv03.5-006', localId: '006', name: 'Charizard ex', image: 'img/sv03.5/006' },
  { id: 'sv03.5-025', localId: '025', name: 'Pikachu', image: 'img/sv03.5/025' },
  { id: 'sv03.5-151', localId: '151', name: 'Mew ex', image: 'img/sv03.5/151' },
  { id: 'sv03.5-199', localId: '199', name: 'Charizard ex', image: 'img/sv03.5/199' },
  { id: 'swsh7-25', localId: '25', name: "Ash's Pikachu", image: null },
  { id: 'swsh7-95', localId: '95', name: 'Umbreon VMAX', image: 'img/swsh7/95' },
  { id: 'A1-025', localId: '025', name: 'Pikachu', image: 'img/A1/025' },
  { id: '30th-065', localId: '065', name: 'Mew', image: 'img/30th/065' },
  { id: '30th-R', localId: 'R', name: 'Mew', image: 'img/30th/R' },
  { id: '30th-G', localId: 'G', name: 'Mew', image: 'img/30th/G' },
  { id: '30th-B', localId: 'B', name: 'Mew', image: 'img/30th/B' },
];

const index = buildCardIndex(raw, sets, new Set(['A1']));
const ids = (query: string, options = {}) =>
  searchCardIndex(index, query, options).hits.map((card) => card.id);

describe('card-search', () => {
  it('normalizza testo e numeri', () => {
    expect(normalizeText('  Pokémon  Ho-Oh ')).toBe('pokemon ho oh');
    expect(normalizeText("Ash's Pikachu")).toBe('ashs pikachu');
    expect(normalizeText('Mr. Mime')).toBe('mr mime');
    expect(normalizeText('sv03.5')).toBe('sv03.5');
    expect(normalizeText('ぴかちゅう')).toBe('ピカチュウ');
    expect(normalizeText('ﾋﾟｶﾁｭｳ')).toBe('ピカチュウ');
    expect(normalizeNumber('025')).toBe('25');
    expect(normalizeNumber('TG03')).toBe('tg3');
    expect(normalizeNumber('#4')).toBe('4');
  });

  it('calcola la distanza di modifica con le trasposizioni', () => {
    expect(editDistance('charzard', 'charizard', 2)).toBe(1);
    expect(editDistance('pikahcu', 'pikachu', 1)).toBe(1);
    expect(editDistance('mew', 'mewtwo', 1)).toBe(2);
  });

  it('costruisce l’indice escludendo le espansioni Pocket', () => {
    expect(index.cards.map((card) => card.id)).not.toContain('A1-025');
    expect(index.cards.find((card) => card.id === 'sv03.5-025')).toMatchObject({
      number: '25',
      image: 'img/sv03.5/025/low.webp',
      set: { name: '151' },
    });
  });

  it('mette prima il nome esatto, poi le carte più recenti', () => {
    expect(ids('pikachu')).toEqual(['sv03.5-025', 'base1-58', 'swsh7-25']);
    expect(ids('charizard')[0]).toBe('base1-4');
    expect(ids('charizard ex')).toEqual(['sv03.5-006', 'sv03.5-199', 'sv03-125']);
  });

  it('combina nome, espansione e numero', () => {
    expect(ids('charizard obsidian flames')).toEqual(['sv03-125']);
    expect(ids('charizard OBF')).toEqual(['sv03-125']);
    // "MEW" è anche la sigla di 151: tutto il set corrisponde, Mew ex resta in cima.
    expect(ids('mew 151')[0]).toBe('sv03.5-151');
    expect(ids('pikachu 025/165')).toEqual(['sv03.5-025']);
    expect(ids('025/165')).toEqual(['sv03.5-025']);
    expect(ids('charizard 4')).toEqual(['base1-4']);
    expect(ids('umbreon swsh7')).toEqual(['swsh7-95']);
  });

  it('trova i numeri fatti di lettere (Mew R/RGB, G/RGB, B/RGB)', () => {
    expect(ids('mew r')).toEqual(['30th-R']);
    expect(ids('mew B/RGB')).toEqual(['30th-B']);
    expect(ids('mew rgb').sort()).toEqual(['30th-B', '30th-G', '30th-R']);
    expect(ids('mew 30th').slice(0, 4).sort()).toEqual(['30th-065', '30th-B', '30th-G', '30th-R']);
  });

  it('tollera gli errori di battitura solo se non c’è altro', () => {
    const typo = searchCardIndex(index, 'charzard');
    expect(typo.approximate).toBe(true);
    // Con la parola corretta vale ancora il bonus del nome esatto.
    expect(typo.hits[0].id).toBe('base1-4');
    expect(searchCardIndex(index, 'charizard').approximate).toBe(false);
    expect(ids('xyzzy')).toEqual([]);
  });

  it('ordina per data e filtra per espansione con le faccette', () => {
    expect(ids('charizard', { sort: 'oldest' })[0]).toBe('base1-4');
    expect(ids('charizard', { sort: 'newest' })[0]).toMatch(/^sv03\.5-/);
    const result = searchCardIndex(index, 'charizard', { setIds: ['sv03.5'] });
    expect(result.hits.map((card) => card.id)).toEqual(['sv03.5-006', 'sv03.5-199']);
    expect(result.facets).toEqual([
      { id: 'sv03.5', name: '151', count: 2 },
      { id: 'sv03', name: 'Obsidian Flames', count: 1 },
      { id: 'base1', name: 'Base Set', count: 1 },
    ]);
  });

  it('accetta carte già trovate per altra via', () => {
    const result = searchCardIndex(index, 'pika 151', {
      preMatched: { ids: new Set(['sv03.5-025']), tokens: ['pika'] },
    });
    expect(result.hits.map((card) => card.id)).toEqual(['sv03.5-025']);
    expect(nameTokens(index, 'pikachu OBF 25')).toEqual(['pikachu']);
    expect(nameTokens(index, 'pikachu promo')).toEqual(['pikachu']);
  });
});

describe('nomi inglesi delle carte giapponesi', () => {
  const jaIndex = buildCardIndex(
    [
      { id: 'SV4K-061', localId: '061', name: 'ナンジャモ', alias: 'Iono' },
      { id: 'SV2a-025', localId: '025', name: 'ピカチュウ', alias: 'Pikachu' },
    ],
    [
      { id: 'SV4K', name: '古代の咆哮', releaseDate: '2023-10-27', official: 66, abbreviation: null, alias: 'Ancient Roar' },
      { id: 'SV2a', name: 'ポケモンカード151', releaseDate: '2023-06-16', official: 165, abbreviation: null, alias: 'Pokémon Card 151' },
    ],
    new Set(),
  );
  const found = (query: string) => searchCardIndex(jaIndex, query).hits.map((card) => card.id);

  it('trova le carte con il nome inglese o con quello originale', () => {
    expect(found('iono')).toEqual(['SV4K-061']);
    expect(found('ナンジャモ')).toEqual(['SV4K-061']);
  });

  it("trova l'espansione con il nome inglese", () => {
    expect(found('pikachu 151')).toEqual(['SV2a-025']);
    expect(found('ancient roar')).toEqual(['SV4K-061']);
  });
});
