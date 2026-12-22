import { attributeRarity, attributeTypes } from './card-attributes';
import { catalogRarity, filledRarity, isMissingRarity, tcgdexRarityName } from './card-rarity';
import { cardTagKeys } from './card-tags';
import { supplementCard } from './catalog-supplement';

// Carte vere: rarity-fills.data.ts e card-attributes.data.ts sono i dati del catalogo.
describe('rarità del catalogo', () => {
  it('riconosce le rarità assenti, anche "None"', () => {
    expect(isMissingRarity('None')).toBe(true);
    expect(isMissingRarity(' ')).toBe(true);
    expect(isMissingRarity(undefined)).toBe(true);
    expect(isMissingRarity('Rare')).toBe(false);
  });

  it('dà i nomi di TCGdex ai simboli, secondo l’era per UR e HR', () => {
    expect(tcgdexRarityName('SAR', 'SV7')).toBe('Special illustration rare');
    expect(tcgdexRarityName('AR', 'SV7')).toBe('Illustration rare');
    expect(tcgdexRarityName('UR', 'SV7')).toBe('Hyper rare');
    expect(tcgdexRarityName('UR', 'S12')).toBe('Secret Rare');
    expect(tcgdexRarityName('UR', 'M2')).toBe('Mega Hyper Rare');
    expect(tcgdexRarityName('HR', 'SM8b')).toBe('Secret Rare');
    expect(tcgdexRarityName('Double rare', 'SV7')).toBe('Double rare');
  });

  it('riempie le carte giapponesi oltre l’elenco principale che TCGdex ha senza', () => {
    // Stellar Miracle: TCGdex dice "None" per le AR, SR, SAR e UR.
    expect(filledRarity('ja', 'SV7', '135')).toBe('UR');
    expect(catalogRarity({ lang: 'ja', setId: 'SV7', localId: '135', rarity: 'None', tcgdexSet: true })).toBe(
      'Hyper rare',
    );
    // Le carte che la rarità ce l'hanno la tengono.
    expect(catalogRarity({ lang: 'ja', setId: 'SV7', localId: '001', rarity: 'Common', tcgdexSet: true })).toBe(
      'Common',
    );
  });

  it('dà la rarità della carta giapponese gemella al cinese tradizionale', () => {
    // Black Bolt: il sito taiwanese non indica la rarità.
    expect(filledRarity('zh-tw', 'SV11B', '001')).toBe('C');
    expect(supplementCard('zh-tw', 'SV11B-001')?.rarity).toBe('C');
  });

  it('prende rarità e tipi dagli attributi di TCGdex quando il catalogo non li ha caricati', () => {
    expect(attributeRarity('en', 'sv03', '001')).toBe('Common');
    expect(attributeTypes('en', 'sv03', '001')).toEqual(['Grass']);
    expect(catalogRarity({ lang: 'en', setId: 'sv03', localId: '001', rarity: '', tcgdexSet: true })).toBe('Common');
    // Le carte senza rarità stampata restano senza.
    expect(catalogRarity({ lang: 'en', setId: 'mfb', localId: '1', rarity: 'None', tcgdexSet: true })).toBe('');
  });

  it('usa la rarità ricavata anche per i tag di ricerca', () => {
    const keys = cardTagKeys({ lang: 'ja', id: 'SV7-135', localId: '135' });
    expect(keys).toEqual(expect.arrayContaining(['rar:hyper']));
  });
});
