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

  it('riconosce le carte cinesi', () => {
    expect(matchesFilters('Pikachu ex S8b T-Chinese', { language: 'ZH' })).toBe(true);
    expect(matchesFilters('Charizard VMAX Chinese Pokemon card', { language: 'ZH' })).toBe(true);
    expect(matchesFilters('寶可夢 皮卡丘 繁中 S8b', { language: 'ZH' })).toBe(true);
    expect(matchesFilters('Pikachu ex S8b Japanese', { language: 'ZH' })).toBe(false);
    expect(matchesFilters('Pikachu ex S8b Chinese Japanese', { language: 'ZH' })).toBe(false);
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
