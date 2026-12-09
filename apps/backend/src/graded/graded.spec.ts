import { BadRequestException } from '@nestjs/common';
import { gradingFields, parseGradedTitle } from './grading';
import { gradedPrice, summarizeGraded } from './graded-listings';
import { psaGrade, toPsaCert } from './psa.client';
import { slotPrice, summarizeBinder } from '../collection/valuation';
import type { MarketCard } from '../pricing/market.service';

const charizard = { name: 'Charizard', localId: '4', officialCount: 102, setName: 'Base Set' };
const listing = (title: string, price: number) => ({ title, price, url: `https://ebay.example/${price}` });

describe('voto dal titolo eBay', () => {
  it.each([
    ['Charizard 4/102 Base Set Holo PSA 10 GEM MINT', 'PSA', '10'],
    ['PSA10 Charizard Base 4/102', 'PSA', '10'],
    ['Charizard 4/102 PSA GEM MINT 10', 'PSA', '10'],
    ['Charizard 4/102 PSA 8.5 NM-MT+', 'PSA', '8.5'],
    ['Charizard 4/102 BGS 9.5 Gem Mint', 'BGS', '9.5'],
    ['Charizard 4/102 Beckett Black Label 10', 'BGS', '10 BL'],
    ['Charizard 4/102 BGS Pristine 10', 'BGS', '10 PRI'],
    ['Charizard 4/102 CGC Pristine 10', 'CGC', '10 PRI'],
    ['Charizard 4/102 CGC 9,5 Mint+', 'CGC', '9.5'],
    ['Charizard 4/102 CCC 9', 'CCC', '9'],
    ['Charizard 4/102 GRAAD 10 ITA', 'GRAAD', '10'],
  ])('%s', (title, company, grade) => {
    expect(parseGradedTitle(title)).toEqual({ company, grade });
  });

  it.each([
    'Charizard 4/102 Base Set Holo Near Mint',
    'Lotto 10 carte PSA 9 Charizard 4/102',
    'Charizard 4/102 pronta per PSA 10',
    'Charizard 4/102 PSA 10 BGS 9.5 coppia',
    'Charizard 4/102 PSA slab only empty case',
  ])('scarta: %s', (title) => {
    expect(parseGradedTitle(title)).toBeNull();
  });
});

describe('gruppi per società e voto', () => {
  const groups = summarizeGraded(
    [
      listing('Charizard 4/102 PSA 10', 3000),
      listing('Charizard 4/102 PSA 10 Gem Mint', 3200),
      listing('Charizard 4/102 PSA 10 portachiavi', 40), // fuori scala: altro oggetto
      listing('Charizard 4/102 PSA 9', 900),
      listing('Charizard 4/102 CGC 9.5', 1100),
      listing('Charizard 4/102 near mint', 300), // non gradata
      listing('Charizard 11/102 PSA 10', 50), // altra carta
    ],
    charizard,
  );

  it('ordina per società e dal voto più alto, togliendo gli estremi', () => {
    expect(groups.map((g) => `${g.company} ${g.grade} ×${g.count} ${g.median}`)).toEqual([
      'PSA 10 ×2 3100',
      'PSA 9 ×1 900',
      'CGC 9.5 ×1 1100',
    ]);
  });

  it('scarta un voto basso che costa più del doppio di un voto alto ben rappresentato', () => {
    const typo = summarizeGraded(
      [
        listing('Charizard 4/102 PSA 9', 400),
        listing('Charizard 4/102 PSA 9', 450),
        listing('Charizard 4/102 PSA 9', 500),
        listing('Charizard 4/102 PSA 1', 1100), // quasi certamente "PSA 10"
        listing('Charizard 4/102 PSA 8', 380),
      ],
      charizard,
    );
    expect(typo.map((g) => `${g.company} ${g.grade} ×${g.count}`)).toEqual(['PSA 9 ×3', 'PSA 8 ×1']);
  });

  it('il prezzo di una gradata è la mediana dello stesso voto', () => {
    expect(gradedPrice(groups, 'PSA', '10')).toBe(3100);
    expect(gradedPrice(groups, 'BGS', '10')).toBeNull();
  });
});

describe('campi di gradazione della tasca', () => {
  const none = { gradingCompany: null, grade: null, certNumber: null };

  it('società e voto validi, certificato ripulito', () => {
    expect(gradingFields(none, { gradingCompany: 'PSA', grade: '10', certNumber: ' 12345678 ' })).toEqual({
      gradingCompany: 'PSA',
      grade: '10',
      certNumber: '12345678',
    });
  });

  it('senza società non restano voto e certificato', () => {
    const current = { gradingCompany: 'PSA' as const, grade: '9', certNumber: '1234' };
    expect(gradingFields(current, { gradingCompany: null })).toEqual(none);
  });

  it('rifiuta un voto che la società non usa', () => {
    expect(() => gradingFields(none, { gradingCompany: 'PSA', grade: '9.5' })).toThrow(BadRequestException);
    expect(() => gradingFields(none, { gradingCompany: 'CGC' })).toThrow(BadRequestException);
  });
});

describe('certificato PSA', () => {
  it('legge i campi e il voto numerico', () => {
    const cert = toPsaCert({
      PSACert: {
        CertNumber: '12345678',
        SpecID: 54321,
        Year: '1999',
        Brand: 'POKEMON GAME',
        Subject: 'CHARIZARD-HOLO',
        CardNumber: '4',
        CardGrade: 'GEM MT 10',
        TotalPopulation: 121,
        PopulationHigher: 0,
      },
    });
    expect(cert).toMatchObject({
      certNumber: '12345678',
      specId: 54321,
      subject: 'CHARIZARD-HOLO',
      grade: '10',
      totalPopulation: 121,
      populationHigher: 0,
    });
  });

  it('risposte senza certificato', () => {
    expect(toPsaCert({ IsValidRequest: true, ServerMessage: 'No data found' })).toBeNull();
    expect(psaGrade('AUTHENTIC')).toBe('A');
    expect(psaGrade('NM-MT 8.5')).toBe('8.5');
  });
});

describe('valore delle gradate', () => {
  const card = { id: 'base1-4', trend: 300, trendFoil: null } as MarketCard;
  const graded = new Map([['base1-4|PSA|10', 3100]]);
  const slot = (grade: string | null) => ({
    tcgdexCardId: 'base1-4',
    quantity: 1,
    condition: null,
    language: null,
    variant: null,
    gradingCompany: grade ? ('PSA' as const) : null,
    grade,
  });

  it('una gradata vale il prezzo del suo voto, o quello sciolto se mancano inserzioni', () => {
    expect(slotPrice(slot('10'), card, graded)).toEqual({ price: 3100, graded: 'priced' });
    expect(slotPrice(slot('9'), card, graded)).toEqual({ price: 300, graded: 'raw' });
    expect(slotPrice(slot(null), card, graded)).toEqual({ price: 300, graded: null });
  });

  it('il binder conta gradate e gradate valutate come sciolte', () => {
    const summary = summarizeBinder(
      { id: 'b', name: 'B', type: 'FREE', slots: [slot('10'), { ...slot('9'), tcgdexCardId: 'base1-4' }] },
      new Map([['base1-4', card]]),
      graded,
    );
    expect(summary).toMatchObject({ value: 3400, graded: 2, gradedAtRawPrice: 1 });
  });
});
