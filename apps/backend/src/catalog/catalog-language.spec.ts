import {
  baseSpeciesName,
  distinctDexIds,
  imagesFirst,
  isCjkQuery,
  isInternationalLanguage,
  languageCacheKey,
  listingNameForAsianCard,
  parseCatalogId,
  qualifyCatalogId,
  tcgdexCardUrl,
} from './catalog-language';

describe('catalog-language', () => {
  it('riconosce le query in giapponese', () => {
    expect(isCjkQuery('ピカチュウ')).toBe(true);
    expect(isCjkQuery('ﾋﾟｶﾁｭｳ')).toBe(true);
    expect(isCjkQuery('リザードン ex')).toBe(true);
    expect(isCjkQuery('博士の研究')).toBe(true);
    expect(isCjkQuery('皮卡丘')).toBe(true);
    expect(isCjkQuery('噴火龍ex')).toBe(true);
    expect(isCjkQuery('pikachu')).toBe(false);
    expect(isCjkQuery('Charizard ex')).toBe(false);
  });

  it("lascia invariate le chiavi di cache dell'inglese", () => {
    expect(languageCacheKey('catalog:expansions:all', 'en')).toBe('catalog:expansions:all');
    expect(languageCacheKey('catalog:expansions:all', 'ja')).toBe('catalog:expansions:all:ja');
  });

  it('raccoglie i numeri di Pokédex senza duplicati e con un limite', () => {
    expect(distinctDexIds([[25], [25], undefined, [4, 5], [6]], 3)).toEqual([25, 4, 5]);
    expect(distinctDexIds([], 5)).toEqual([]);
  });

  it("mette prima le carte con l'immagine, mantenendo l'ordine", () => {
    const cards = [
      { id: 'a', image: null },
      { id: 'b', image: 'x' },
      { id: 'c' },
      { id: 'd', image: 'y' },
    ];
    expect(imagesFirst(cards).map((c) => c.id)).toEqual(['b', 'd', 'a', 'c']);
  });

  it("qualifica gli id delle lingue diverse dall'inglese", () => {
    expect(qualifyCatalogId('sv03.5-025', 'en')).toBe('sv03.5-025');
    expect(qualifyCatalogId('SV2a-025', 'ja')).toBe('ja:SV2a-025');
    expect(parseCatalogId('ja:SV2a-025')).toEqual({ lang: 'ja', id: 'SV2a-025' });
    expect(parseCatalogId('ja:SV2a')).toEqual({ lang: 'ja', id: 'SV2a' });
    expect(parseCatalogId('sv03.5-025')).toEqual({ lang: 'en', id: 'sv03.5-025' });
    expect(parseCatalogId('P-A-009')).toEqual({ lang: 'en', id: 'P-A-009' });
    expect(qualifyCatalogId('S8b-001', 'zh-tw')).toBe('zh-tw:S8b-001');
    expect(parseCatalogId('zh-tw:S8b-001')).toEqual({ lang: 'zh-tw', id: 'S8b-001' });
    expect(parseCatalogId('zh-tw:SV-P-001')).toEqual({ lang: 'zh-tw', id: 'SV-P-001' });
    expect(qualifyCatalogId('sv03.5-025', 'it')).toBe('it:sv03.5-025');
    expect(parseCatalogId('it:sv03.5-025')).toEqual({ lang: 'it', id: 'sv03.5-025' });
    expect(parseCatalogId('it:sv03.5')).toEqual({ lang: 'it', id: 'sv03.5' });
  });

  it("tratta l'italiano come l'inglese per espansioni ed esclusioni", () => {
    expect(isInternationalLanguage('en')).toBe(true);
    expect(isInternationalLanguage('it')).toBe(true);
    expect(isInternationalLanguage('ja')).toBe(false);
    expect(isInternationalLanguage('zh-cn')).toBe(false);
  });

  it("costruisce l'indirizzo TCGdex nella lingua della carta", () => {
    expect(tcgdexCardUrl('sv03.5-025')).toBe('https://api.tcgdex.net/v2/en/cards/sv03.5-025');
    expect(tcgdexCardUrl('ja:SV2a-025')).toBe('https://api.tcgdex.net/v2/ja/cards/SV2a-025');
    expect(tcgdexCardUrl('it:sv03.5-025')).toBe('https://api.tcgdex.net/v2/it/cards/sv03.5-025');
    expect(tcgdexCardUrl('zh-tw:S8b-001')).toBe('https://api.tcgdex.net/v2/zh-tw/cards/S8b-001');
  });

  it('dà alle carte giapponesi e cinesi il nome usato nelle inserzioni', () => {
    expect(baseSpeciesName(['Pikachu ex', "Ash's Pikachu", 'Pikachu', 'Pikachu V'])).toBe('Pikachu');
    expect(baseSpeciesName([])).toBeNull();
    expect(listingNameForAsianCard('ピカチュウ', 'Pikachu')).toBe('Pikachu');
    expect(listingNameForAsianCard('ピカチュウex', 'Pikachu')).toBe('Pikachu ex');
    expect(listingNameForAsianCard('リザードンVMAX', 'Charizard')).toBe('Charizard VMAX');
    expect(listingNameForAsianCard('かがやくリザードン', 'Charizard')).toBe('Charizard');
    expect(listingNameForAsianCard('博士の研究', null)).toBe('博士の研究');
    expect(listingNameForAsianCard('皮卡丘ex', 'Pikachu')).toBe('Pikachu ex');
    expect(listingNameForAsianCard('噴火龍VMAX', 'Charizard')).toBe('Charizard VMAX');
  });
});
