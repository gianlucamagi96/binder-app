import type { ImportRow } from './csv';

export type ExistingSlot = {
  id: string;
  tcgdexCardId: string | null;
  quantity: number;
  condition: string | null;
  language: string | null;
  variant: string | null;
};

// Dove finisce ogni riga: nello slot che ha già la stessa carta (stessi
// attributi, oppure non ancora posseduta), altrimenti nel primo slot vuoto,
// altrimenti in pagine nuove. La quantità sostituisce quella presente, così
// reimportare lo stesso file non raddoppia le copie.
export function planImport(slots: ExistingSlot[], rows: ImportRow[]) {
  const used = new Set<string>();
  const updates: { slotId: string; row: ImportRow }[] = [];
  const overflow: ImportRow[] = [];
  const free = slots.filter((s) => !s.tcgdexCardId);

  const pending = rows.filter((row) => {
    const same = slots.find(
      (s) =>
        !used.has(s.id) &&
        s.tcgdexCardId === row.cardId &&
        s.quantity > 0 &&
        s.condition === row.condition &&
        s.language === row.language &&
        s.variant === row.variant,
    );
    if (!same) return true;
    used.add(same.id);
    updates.push({ slotId: same.id, row });
    return false;
  });

  for (const row of pending) {
    const unowned = slots.find(
      (s) => !used.has(s.id) && s.tcgdexCardId === row.cardId && s.quantity === 0,
    );
    const target = unowned ?? free.shift();
    if (!target) {
      overflow.push(row);
      continue;
    }
    used.add(target.id);
    updates.push({ slotId: target.id, row });
  }

  return { updates, overflow };
}
