import { matchesFilters, searchQuery } from './attribute-filter';

describe('matchesFilters', () => {
  it('tiene solo la lingua dichiarata nel titolo', () => {
    expect(matchesFilters('Charizard 4/102 ITA holo', { language: 'IT' })).toBe(true);
    expect(matchesFilters('Charizard 4/102 Italiano', { language: 'IT' })).toBe(true);
    expect(matchesFilters('Charizard 4/102 English', { language: 'IT' })).toBe(false);
    expect(matchesFilters('Charizard 4/102', { language: 'IT' })).toBe(false);
    expect(matchesFilters('Charizard 4/102 ITA ENG', { language: 'IT' })).toBe(false);
    expect(matchesFilters('Pikachu 025/165 Français', { language: 'FR' })).toBe(true);
  });

  it('distingue le varianti', () => {
    const reverse = 'Pikachu 025/165 Reverse Holo';
    expect(matchesFilters(reverse, { variant: 'reverse' })).toBe(true);
    expect(matchesFilters(reverse, { variant: 'holo' })).toBe(false);
    expect(matchesFilters(reverse, { variant: 'normal' })).toBe(false);
    expect(matchesFilters('Pikachu 025/165 comune', { variant: 'normal' })).toBe(true);
    expect(matchesFilters('Charizard 4/102 1a Edizione', { variant: 'firstEdition' })).toBe(true);
    expect(matchesFilters('Charizard 4/102 1999', { variant: 'firstEdition' })).toBe(false);
  });

  it('chiede a eBay i sinonimi della lingua', () => {
    expect(searchQuery('Charizard 4/102', { language: 'IT' })).toBe(
      'Charizard 4/102 (ita,italiano,italiana)',
    );
  });
});
