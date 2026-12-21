import {
  compareLocalIds,
  supplementCard,
  supplementSet,
  supplementSets,
  SUPPLEMENT_LANGUAGES,
} from './catalog-supplement';

describe('catalog-supplement', () => {
  it('completa le espansioni TCGdex vuote', () => {
    const set = supplementSet('ja', 'S4a');
    expect(set?.extendsTcgdex).toBe(true);
    expect(set?.cards.length).toBeGreaterThan(300);
  });

  it('aggiunge espansioni che TCGdex non ha', () => {
    const fresh = supplementSets('ja').filter((set) => !set.extendsTcgdex);
    expect(fresh.map((set) => set.id)).toEqual(expect.arrayContaining(['SMP', 'XYP', 'SI']));
    const taiwan = supplementSets('zh-tw').filter((set) => !set.extendsTcgdex);
    expect(taiwan.map((set) => set.id)).toEqual(expect.arrayContaining(['M1L', 'M2a', 'SV11B', 'AC1a']));
  });

  it('ha id unici per lingua', () => {
    for (const lang of SUPPLEMENT_LANGUAGES) {
      const ids = supplementSets(lang).flatMap((set) => set.cards.map((card) => card.id));
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('trova le carte per id, con immagine e nome', () => {
    const card = supplementCard('ja', 'S4a-001');
    expect(card?.name).toBeTruthy();
    expect(card?.setId).toBe('S4a');
    expect(card?.image.low).toMatch(/^https:\/\//);
    expect(supplementCard('zh-tw', 'M2a-077')?.image.high).toMatch(/^https:\/\/asia\.pokemon-card\.com\/tw\//);
  });

  it('il cinese semplificato è tutto locale, con i nomi inglesi', () => {
    const set = supplementSet('zh-cn', 'CSV10.5C');
    expect(set?.extendsTcgdex).toBe(false);
    expect(set?.nameEn).toBe('Black Bolt');
    const card = supplementCard('zh-cn', 'CSV10.5C-001');
    expect(card).toMatchObject({ name: '藤藤蛇', nameEn: 'Snivy' });
    // Gemella giapponese: stessa stampa.
    expect(card?.image.low).toMatch(/\/ja\/|_JP_/);
  });

  it('le rare alternative non prendono l’immagine della carta base internazionale', () => {
    for (const set of supplementSets('zh-cn')) {
      for (const card of set.cards) {
        if (['SAR', 'SR', 'AR', 'UR', 'HR'].includes(card.rarity) && card.image.low) {
          expect(card.image.low).not.toMatch(/assets\.tcgdex\.net\/en\//);
        }
      }
    }
  });

  it('le Gem Pack senza immagine prendono la scansione cinese di PokéCottage', () => {
    // 0107: Sprigatito ★★, illustrazione esclusiva cinese.
    const card = supplementCard('zh-cn', 'CBB1C-0107');
    expect(card?.image.low).toMatch(/^https:\/\/pokecottagecdn\.com\/mastersets\/images\/cards\/.+__107__Sprigatito__.+__thumb\.webp$/);
    expect(card?.image.high).toBe(card?.image.low?.replace(/__thumb\.webp$/, '__large.webp'));
    // Anche VOL.6 e VOL.7.
    expect(supplementCard('zh-cn', 'CBB7C-0307')?.image.high).toMatch(/cbb7c__0307__holo__large\.webp$/);
    // Collect 151: dalla lista visuale, una sola risoluzione.
    const mew = supplementCard('zh-cn', '151C-JING-191');
    expect(mew?.image.low).toMatch(/^https:\/\/images\.squarespace-cdn\.com\/content\/.+Mew-191/);
    expect(mew?.image.high).toBe(mew?.image.low);
    // Le carte che hanno già un'immagine la tengono.
    expect(supplementCard('zh-cn', 'CBB1C-0101')?.image.low).toMatch(/assets\.tcgdex\.net/);
    // Solo il cinese semplificato.
    expect(supplementCard('zh-tw', 'M2a-077')?.image.low).not.toMatch(/pokecottage|squarespace/);
  });

  it('ha numeri senza caratteri che rompono gli id', () => {
    for (const lang of SUPPLEMENT_LANGUAGES) {
      for (const set of supplementSets(lang)) {
        for (const card of set.cards) expect(card.localId).toMatch(/^[A-Za-z0-9.]+$/);
      }
    }
  });

  it('ordina i numeri come in collezione', () => {
    expect(['010', '002', 'TG03', '100'].sort(compareLocalIds)).toEqual(['002', '010', '100', 'TG03']);
  });
});
