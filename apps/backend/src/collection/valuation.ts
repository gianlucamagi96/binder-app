import type { MarketCard } from '../pricing/market.service';

export type OwnedSlot = {
  tcgdexCardId: string | null;
  quantity: number;
  condition: string | null;
  language: string | null;
  variant: string | null;
};

export type BinderInput = {
  id: string;
  name: string;
  type: string;
  slots: OwnedSlot[];
};

// La reverse segue il prezzo foil di Cardmarket; le altre varianti la
// tendenza base. Lingua e condizione non cambiano la stima: la fonte non le
// distingue.
export function unitPrice(card: MarketCard | undefined, variant: string | null): number | null {
  if (!card) return null;
  if (variant === 'reverse') return card.trendFoil ?? card.trend;
  return card.trend ?? card.trendFoil;
}

const cents = (value: number) => Math.round(value * 100) / 100;

export function summarizeBinder(binder: BinderInput, cards: Map<string, MarketCard>) {
  const isChecklist = binder.type === 'EXPANSION' || binder.type === 'ARTIST';
  const filled = binder.slots.filter((s) => s.tcgdexCardId);
  const owned = filled.filter((s) => s.quantity >= 1);
  const missing = isChecklist ? filled.filter((s) => s.quantity === 0) : [];

  let value = 0;
  let unpriced = 0;
  for (const slot of owned) {
    const price = unitPrice(cards.get(slot.tcgdexCardId!), slot.variant);
    if (price === null) unpriced += slot.quantity;
    else value += price * slot.quantity;
  }

  let missingCost = 0;
  let missingUnpriced = 0;
  for (const slot of missing) {
    const price = unitPrice(cards.get(slot.tcgdexCardId!), null);
    if (price === null) missingUnpriced += 1;
    else missingCost += price;
  }

  return {
    id: binder.id,
    name: binder.name,
    type: binder.type,
    copies: owned.reduce((total, s) => total + s.quantity, 0),
    value: cents(value),
    unpriced,
    checklist: isChecklist
      ? {
          owned: owned.length,
          total: filled.length,
          missing: missing.length,
          missingCost: cents(missingCost),
          missingUnpriced,
        }
      : null,
  };
}

// Doppioni: stessa carta, variante, lingua e condizione in più di una copia,
// sommando tutti i binder.
export function findDuplicates(binders: BinderInput[], cards: Map<string, MarketCard>) {
  const groups = new Map<string, { slot: OwnedSlot; quantity: number; binders: Set<string> }>();
  for (const binder of binders) {
    for (const slot of binder.slots) {
      if (!slot.tcgdexCardId || slot.quantity < 1) continue;
      const key = [slot.tcgdexCardId, slot.variant, slot.language, slot.condition].join('|');
      const group = groups.get(key) ?? { slot, quantity: 0, binders: new Set<string>() };
      group.quantity += slot.quantity;
      group.binders.add(binder.name);
      groups.set(key, group);
    }
  }

  return [...groups.values()]
    .filter((group) => group.quantity > 1)
    .map(({ slot, quantity, binders: names }) => {
      const card = cards.get(slot.tcgdexCardId!);
      const price = unitPrice(card, slot.variant);
      const extra = quantity - 1;
      return {
        cardId: slot.tcgdexCardId!,
        name: card?.name ?? slot.tcgdexCardId!,
        setName: card?.setName ?? '',
        number: card?.localId ?? '',
        image: card?.image ?? null,
        variant: slot.variant,
        language: slot.language,
        condition: slot.condition,
        quantity,
        extra,
        extraValue: price === null ? null : cents(price * extra),
        binders: [...names],
      };
    })
    .sort((a, b) => (b.extraValue ?? 0) - (a.extraValue ?? 0));
}
