import { englishCardName, englishSearchAlias, englishSetName, localizeCard } from './english-names';

describe('english-names', () => {
  it('traduce le carte giapponesi e cinesi del dizionario', () => {
    expect(englishCardName('ピカチュウ', 'ja')).toBe('Pikachu');
    expect(englishCardName('ナンジャモ', 'ja')).toBe('Iono');
    expect(englishCardName('皮卡丘', 'zh-tw')).toBe('Pikachu');
  });

  it('ricava energie base, suffissi e note tra parentesi', () => {
    expect(englishCardName('基本草エネルギー', 'ja')).toBe('Basic Grass Energy');
    expect(englishCardName('基本【雷】能量', 'zh-tw')).toBe('Basic Lightning Energy');
    expect(englishCardName('ソルガレオGX', 'ja')).toMatch(/^Solgaleo GX$/);
    expect(englishCardName('老大的指令（坂木）', 'zh-tw')).toBeDefined();
  });

  it('non traduce nomi già latini, inglesi o sconosciuti', () => {
    expect(englishCardName('Pikachu', 'en')).toBeUndefined();
    expect(englishCardName('Mareep', 'ja')).toBeUndefined();
    expect(englishCardName('存在しないカード名', 'ja')).toBeUndefined();
  });

  it('dà il nome inglese delle espansioni per lingua', () => {
    expect(englishSetName('SV2a', 'ja')).toBe('Pokémon Card 151');
    expect(englishSetName('SV2a', 'en')).toBeUndefined();
  });

  it('aggiunge nameEn alla carta e alla sua espansione', () => {
    const card = localizeCard(
      { id: 'ja:SV2a-025', name: 'ピカチュウ', set: { id: 'SV2a', name: 'ポケモンカード151' } },
      'ja',
    );
    expect(card).toEqual({
      id: 'ja:SV2a-025',
      name: 'ピカチュウ',
      nameEn: 'Pikachu',
      set: { id: 'SV2a', name: 'ポケモンカード151', nameEn: 'Pokémon Card 151' },
    });
  });

  it('usa il nome inglese della fonte per le carte dei supplementi', () => {
    const card = localizeCard({ id: 'zh-cn:CSV10.5C-003', name: '君主蛇ex', set: null }, 'zh-cn');
    expect(card.nameEn).toBe('Serperior ex');
  });

  it('traduce i nomi descrittivi delle promo giapponesi', () => {
    expect(englishCardName('ポンチョを着たピカチュウ', 'ja')).toBe('Poncho-wearing Pikachu');
    expect(englishCardName('ポンチョを着たイーブイ', 'ja')).toBe('Poncho-wearing Eevee');
  });

  it('per la ricerca ripiega sulla specie contenuta nel nome', () => {
    expect(englishSearchAlias('ピカチュウ', 'ja')).toBe('Pikachu');
    expect(englishSearchAlias('ハロウィンのピカチュウ', 'ja')).toBe('Pikachu');
    expect(englishSearchAlias('ピカチュウ', 'en')).toBeUndefined();
  });
});
