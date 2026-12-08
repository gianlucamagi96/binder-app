import type { MarketCard } from '../pricing/market.service';
import { parseCsv, readImportRows, toCsv } from './csv';
import { planImport } from './import-plan';
import { countableBinders, findDuplicates, summarizeBinder, type OwnedSlot } from './valuation';

const card: MarketCard = {
  id: 'base1-4', name: 'Charizard', setName: 'Base Set', localId: '4',
  image: null, trend: 100, trendFoil: 40,
};
const cards = new Map([[card.id, card]]);
const slot = (quantity: number, extra: Partial<OwnedSlot> = {}): OwnedSlot => ({
  tcgdexCardId: card.id, quantity, condition: null, language: null, variant: null, ...extra,
});

describe('valore della collezione', () => {
  it('somma le copie possedute e il costo delle mancanti', () => {
    const summary = summarizeBinder(
      {
        id: 'b', name: 'Base', type: 'EXPANSION',
        slots: [slot(2), slot(1, { variant: 'reverse' }), slot(0)],
      },
      cards,
    );
    expect(summary).toMatchObject({ copies: 3, value: 240, unpriced: 0 });
    expect(summary.checklist).toMatchObject({ owned: 2, total: 3, missing: 1, missingCost: 100 });
  });

  it('conta una carta una volta sola anche se è in più binder', () => {
    const other = { ...card, id: 'base1-2', name: 'Blastoise' };
    const all = new Map([...cards, [other.id, other]]);
    const binders = countableBinders([
      { id: 'c', name: 'Le mie carte', type: 'COLLECTION', slots: [slot(1), slot(1, { tcgdexCardId: other.id })] },
      { id: 'e', name: 'Base', type: 'EXPANSION', slots: [slot(1), slot(0, { tcgdexCardId: other.id })] },
      { id: 'a', name: 'Artista', type: 'ARTIST', slots: [slot(1)] },
    ]);
    const [mine, base, artist] = binders.map((b) => summarizeBinder(b, all));
    // Charizard conta in "Base" (non in "Le mie carte"), Blastoise solo in "Le mie carte".
    expect(mine).toMatchObject({ copies: 1, value: 100, alsoElsewhere: 1 });
    expect(base).toMatchObject({ copies: 1, value: 100 });
    expect(artist).toMatchObject({ copies: 0, value: 0, alsoElsewhere: 1 });
    // Il completamento dei checklist non cambia.
    expect(artist.checklist).toMatchObject({ owned: 1, total: 1 });
    expect(findDuplicates(binders, all)).toHaveLength(0);
  });

  it('tiene il binder con più copie e i doppioni veri', () => {
    const binders = countableBinders([
      { id: 'c', name: 'Le mie carte', type: 'COLLECTION', slots: [slot(1)] },
      { id: 'f', name: 'Scambi', type: 'FREE', slots: [slot(3)] },
    ]);
    expect(summarizeBinder(binders[1], cards)).toMatchObject({ copies: 3, value: 300 });
    expect(findDuplicates(binders, cards)[0]).toMatchObject({ quantity: 3, extra: 2 });
  });

  it('conta i doppioni solo tra copie con gli stessi attributi', () => {
    const duplicates = findDuplicates(
      [
        { id: 'a', name: 'A', type: 'FREE', slots: [slot(1), slot(1, { language: 'IT' })] },
        { id: 'b', name: 'B', type: 'FREE', slots: [slot(2)] },
      ],
      cards,
    );
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]).toMatchObject({ quantity: 3, extra: 2, extraValue: 200, binders: ['A', 'B'] });
  });
});

describe('CSV', () => {
  it('rilegge quello che esporta', () => {
    const csv = toCsv([['Mio, "binder"', 'base1-4', '=1+1', 'Base', '4', 2, 'NM', 'IT', 'holo']]);
    expect(parseCsv(csv)[1]).toEqual([
      'Mio, "binder"', 'base1-4', "'=1+1", 'Base', '4', '2', 'NM', 'IT', 'holo',
    ]);
    expect(readImportRows(csv).rows).toEqual([
      { cardId: 'base1-4', quantity: 2, condition: 'NM', language: 'IT', variant: 'holo' },
    ]);
  });

  it('accetta il punto e virgola, somma i duplicati e segnala le righe errate', () => {
    const result = readImportRows('card_id;quantity;language\nbase1-4;1;it\nbase1-4;2;IT\nbase1-4;x;IT\n');
    expect(result.rows).toMatchObject([{ quantity: 3, language: 'IT' }]);
    expect(result.errors).toEqual([{ line: 4, message: 'quantity non valida' }]);
  });
});

describe('planImport', () => {
  const row = { cardId: 'base1-4', quantity: 2, condition: null, language: null, variant: null };

  it('riempie la checklist, poi le buste vuote, poi segnala le pagine mancanti', () => {
    const slots = [
      { ...slot(0), id: 'checklist' },
      { ...slot(0), id: 'vuoto', tcgdexCardId: null },
    ];
    const plan = planImport(slots, [row, { ...row, language: 'IT' }, { ...row, language: 'EN' }]);
    expect(plan.updates.map((u) => u.slotId)).toEqual(['checklist', 'vuoto']);
    expect(plan.overflow).toHaveLength(1);
  });

  it('aggiorna lo stesso slot se si reimporta', () => {
    const plan = planImport([{ ...slot(2), id: 'a' }], [row]);
    expect(plan.updates).toEqual([{ slotId: 'a', row }]);
  });
});
