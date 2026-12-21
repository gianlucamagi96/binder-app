import { buildCardIndex, nameTokens, searchCardIndex, type IndexedSet, type RawCard } from './card-search';
import { cardTagKeys, describeTags, dexFromEnglishName, tagTerms } from './card-tags';

// Carte vere: gli attributi vengono da card-attributes.data.ts (TCGdex).
describe('cardTagKeys', () => {
  it('ricava categoria, tipo, stadio, rarità, regione e illustratore', () => {
    const keys = cardTagKeys({ lang: 'en', id: 'base1-4', localId: '4', englishName: 'Charizard' });
    expect(keys).toEqual(
      expect.arrayContaining([
        'cat:pokemon',
        'type:fire',
        'stage:2',
        'rar:rare',
        'var:holo',
        'var:first-edition',
        'var:shadowless',
        'gen:1',
        'region:kanto',
        'illus:Mitsuhiro Arita',
      ]),
    );
  });

  it('usa gli stessi attributi per il catalogo italiano', () => {
    expect(cardTagKeys({ lang: 'it', id: 'base1-4', localId: '4' })).toContain('illus:Mitsuhiro Arita');
  });

  it('riconosce SAR, full art e alt art', () => {
    const keys = cardTagKeys({ lang: 'en', id: 'sv03.5-199', localId: '199', englishName: 'Charizard ex' });
    expect(keys).toEqual(
      expect.arrayContaining(['rar:special-illustration', 'rar:full-art', 'rar:alt-art', 'mech:ex', 'reg:G']),
    );
  });

  it('forme regionali e Pokémon di un allenatore dal nome inglese', () => {
    const keys = cardTagKeys({ lang: 'en', id: 'sm1-1', localId: '1', englishName: "Misty's Alolan Vulpix" });
    expect(keys).toEqual(
      expect.arrayContaining(['pokemon:regional-form', 'region:alola', 'pokemon:trainer-owned', 'owner:Misty']),
    );
  });

  it('carte senza attributi: rarità, tipi e specie dai dati del catalogo', () => {
    const keys = cardTagKeys({
      lang: 'ja',
      id: 'XX1-001',
      localId: '001',
      englishName: 'Pikachu ex',
      rarity: 'SAR',
      types: ['Lightning'],
      hp: 200,
    });
    expect(keys).toEqual(
      expect.arrayContaining([
        'cat:pokemon',
        'type:lightning',
        'rar:special-illustration',
        'mech:ex',
        'gen:1',
        'region:kanto',
      ]),
    );
  });

  it('cinese semplificato: attributi della carta gemella, rarità del catalogo', () => {
    // Gem Pack: rarità con i simboli, attributi della carta giapponese gemella.
    const keys = cardTagKeys({ lang: 'zh-cn', id: 'CSV10.6C-001', localId: '001' });
    expect(keys).toEqual(expect.arrayContaining(['cat:pokemon', 'type:grass', 'stage:basic', 'rar:common']));
  });

  it('evoluzioni di Eevee, ma non Eevee', () => {
    expect(cardTagKeys({ lang: 'en', id: 'x-1', localId: '1', englishName: 'Umbreon VMAX', hp: 310 })).toContain(
      'pokemon:eeveelution',
    );
    expect(cardTagKeys({ lang: 'en', id: 'x-1', localId: '1', englishName: 'Eevee', hp: 60 })).not.toContain(
      'pokemon:eeveelution',
    );
  });
});

describe('dexFromEnglishName', () => {
  it('toglie meccaniche, forme e allenatore', () => {
    expect(dexFromEnglishName('Pikachu')).toBe(25);
    expect(dexFromEnglishName('Alolan Vulpix V')).toBe(37);
    expect(dexFromEnglishName("Team Rocket's Mewtwo ex")).toBe(150);
    expect(dexFromEnglishName('M Charizard-EX')).toBe(6);
    expect(dexFromEnglishName('Professor Oak')).toBeNull();
  });
});

describe('tagTerms e describeTags', () => {
  it('sinonimi in più lingue, normalizzati', () => {
    expect(tagTerms('type:fire')).toEqual(expect.arrayContaining(['fuoco', 'fire', '炎']));
    expect(tagTerms('type:darkness')).toContain('oscurita');
  });

  it("l'illustratore si cerca per nome intero o per cognome", () => {
    expect(tagTerms('illus:Shinji Kanda')).toEqual(['shinji kanda', 'shinji', 'kanda']);
    expect(tagTerms('illus:5ban Graphics')).toEqual(['5ban graphics', '5ban']);
  });

  it('etichette in italiano, ordinate per gruppo', () => {
    const tags = describeTags(['illus:Shinji Kanda', 'type:fire', 'cat:pokemon']);
    expect(tags.map((tag) => tag.label)).toEqual(['Pokémon', 'Fuoco', 'Shinji Kanda']);
    expect(tags[1].query).toBe('fuoco');
  });
});

describe('ricerca con i tag', () => {
  const sets: IndexedSet[] = [
    { id: 'base1', name: 'Base Set', releaseDate: '1999-01-09', official: 102, abbreviation: 'BS' },
    { id: 'bw11', name: 'Fuoco Bianco', releaseDate: '2012-01-01', official: 100, abbreviation: null },
    { id: '30th', name: '30th Celebration', releaseDate: '2026-09-16', official: 128, abbreviation: null },
  ];
  const raw: RawCard[] = [
    { id: 'base1-4', localId: '4', name: 'Charizard', tags: ['type:fire', 'stage:2', 'illus:Mitsuhiro Arita'] },
    { id: 'base1-58', localId: '58', name: 'Pikachu', tags: ['type:lightning', 'stage:basic', 'illus:Mitsuhiro Arita'] },
    { id: '30th-040', localId: '040', name: 'Pikachu', tags: ['type:lightning', 'illus:Shinji Kanda'] },
    { id: '30th-041', localId: '041', name: 'Raichu', tags: ['type:lightning', 'stage:1', 'illus:Shinji Kanda'] },
    { id: 'bw11-10', localId: '10', name: 'Leavanny', tags: ['type:grass', 'stage:2'] },
    { id: 'bw11-11', localId: '11', name: 'Emboar', tags: ['type:fire', 'stage:2'] },
  ];
  const index = buildCardIndex(raw, sets, new Set(), (id) => id, tagTerms);
  const ids = (query: string, options = {}) => searchCardIndex(index, query, options).hits.map((card) => card.id);

  it('nome + illustratore ("pikachu kanda")', () => {
    expect(ids('pikachu kanda')).toEqual(['30th-040']);
    expect(ids('pikachu shinji kanda')).toEqual(['30th-040']);
    expect(ids('kanda')).toEqual(expect.arrayContaining(['30th-040', '30th-041']));
  });

  it('frasi di più parole: "fase 2" è lo stadio, non il numero 2', () => {
    expect(ids('fase 2').sort()).toEqual(['base1-4', 'bw11-10', 'bw11-11']);
  });

  it("il tag vale più di una parola nel nome dell'espansione", () => {
    // "Fuoco Bianco" contiene "fuoco", ma prima vengono le carte di tipo Fuoco.
    const hits = ids('fuoco fase 2');
    expect(hits.slice(0, 2).sort()).toEqual(['base1-4', 'bw11-11']);
    expect(hits[2]).toBe('bw11-10');
  });

  it('tag personali: solo le carte indicate', () => {
    const personal = new Map([['deck lugia', new Set(['base1-58'])]]);
    expect(ids('deck lugia', { personal })).toEqual(['base1-58']);
    expect(ids('pikachu deck lugia', { personal })).toEqual(['base1-58']);
    expect(ids('deck lugia')).toEqual([]);
  });

  it('le parole dei tag non sono nomi di specie', () => {
    expect(nameTokens(index, 'pikachu kanda')).toEqual(['pikachu']);
    expect(nameTokens(index, 'kanda')).toEqual([]);
  });
});
