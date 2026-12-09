import type { GradingCompany } from '@prisma/client';
import type { MarketCard } from '../pricing/market.service';

export type OwnedSlot = {
  tcgdexCardId: string | null;
  quantity: number;
  condition: string | null;
  language: string | null;
  variant: string | null;
  gradingCompany?: GradingCompany | null;
  grade?: string | null;
};

/** Prezzi delle gradate possedute, per "carta|società|voto" (vedi GradedService.priceMap). */
export type GradedPrices = Map<string, number>;

export const gradedKey = (slot: OwnedSlot) =>
  slot.tcgdexCardId && slot.gradingCompany && slot.grade
    ? `${slot.tcgdexCardId}|${slot.gradingCompany}|${slot.grade}`
    : null;

/**
 * Prezzo di una copia: una gradata vale quanto le inserzioni dello stesso
 * voto; se non ce ne sono resta il prezzo della carta non gradata.
 */
export function slotPrice(
  slot: OwnedSlot,
  card: MarketCard | undefined,
  graded: GradedPrices = new Map(),
): { price: number | null; graded: 'priced' | 'raw' | null } {
  const key = gradedKey(slot);
  if (key) {
    const price = graded.get(key);
    if (price !== undefined) return { price, graded: 'priced' };
    return { price: unitPrice(card, slot.variant), graded: 'raw' };
  }
  return { price: unitPrice(card, slot.variant), graded: null };
}

export type BinderInput = {
  id: string;
  name: string;
  type: string;
  slots: OwnedSlot[];
  /** Le tasche che contano per valore, copie e doppioni (vedi countableBinders). */
  countedSlots?: OwnedSlot[];
  /** Copie possedute qui ma contate in un altro binder. */
  alsoElsewhere?: number;
};

/**
 * Posseduta/mancante è unico per carta: la stessa carta segnata in più binder
 * (e sempre in "Le mie carte") è la stessa copia, non una in più. Nei conti
 * ogni carta sta in un binder solo: quello con più copie, a parità un binder
 * diverso da "Le mie carte", poi il primo dell'elenco. Il completamento dei
 * checklist resta calcolato su tutte le tasche.
 */
export function countableBinders(binders: BinderInput[]): BinderInput[] {
  const copiesIn = (binder: BinderInput, cardId: string) =>
    binder.slots.reduce(
      (total, s) => (s.tcgdexCardId === cardId && s.quantity >= 1 ? total + s.quantity : total),
      0,
    );
  const home = new Map<string, { index: number; copies: number; collection: boolean }>();
  binders.forEach((binder, index) => {
    const collection = binder.type === 'COLLECTION';
    for (const slot of binder.slots) {
      if (!slot.tcgdexCardId || slot.quantity < 1) continue;
      const current = home.get(slot.tcgdexCardId);
      if (current?.index === index) continue;
      const copies = copiesIn(binder, slot.tcgdexCardId);
      const better =
        !current ||
        copies > current.copies ||
        (copies === current.copies && current.collection && !collection);
      if (better) home.set(slot.tcgdexCardId, { index, copies, collection });
    }
  });

  return binders.map((binder, index) => {
    const countedSlots: OwnedSlot[] = [];
    let alsoElsewhere = 0;
    for (const slot of binder.slots) {
      const counted =
        !slot.tcgdexCardId || slot.quantity < 1 || home.get(slot.tcgdexCardId)?.index === index;
      if (counted) countedSlots.push(slot);
      else alsoElsewhere += slot.quantity;
    }
    return { ...binder, countedSlots, alsoElsewhere };
  });
}

// La reverse segue il prezzo foil di Cardmarket; le altre varianti la
// tendenza base. Lingua e condizione non cambiano la stima: la fonte non le
// distingue.
export function unitPrice(card: MarketCard | undefined, variant: string | null): number | null {
  if (!card) return null;
  if (variant === 'reverse') return card.trendFoil ?? card.trend;
  return card.trend ?? card.trendFoil;
}

const cents = (value: number) => Math.round(value * 100) / 100;

export function summarizeBinder(
  binder: BinderInput,
  cards: Map<string, MarketCard>,
  graded: GradedPrices = new Map(),
) {
  const isChecklist = binder.type === 'EXPANSION' || binder.type === 'ARTIST';
  const filled = binder.slots.filter((s) => s.tcgdexCardId);
  const owned = filled.filter((s) => s.quantity >= 1);
  const missing = isChecklist ? filled.filter((s) => s.quantity === 0) : [];
  const counted = (binder.countedSlots ?? binder.slots).filter(
    (s) => s.tcgdexCardId && s.quantity >= 1,
  );

  let value = 0;
  let unpriced = 0;
  let gradedCopies = 0;
  let gradedAtRawPrice = 0;
  for (const slot of counted) {
    const { price, graded: kind } = slotPrice(slot, cards.get(slot.tcgdexCardId!), graded);
    if (kind) gradedCopies += slot.quantity;
    if (kind === 'raw') gradedAtRawPrice += slot.quantity;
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
    copies: counted.reduce((total, s) => total + s.quantity, 0),
    value: cents(value),
    unpriced,
    ...(gradedCopies ? { graded: gradedCopies, gradedAtRawPrice } : {}),
    ...(binder.alsoElsewhere ? { alsoElsewhere: binder.alsoElsewhere } : {}),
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
export function findDuplicates(
  binders: BinderInput[],
  cards: Map<string, MarketCard>,
  graded: GradedPrices = new Map(),
) {
  const groups = new Map<string, { slot: OwnedSlot; quantity: number; binders: Set<string> }>();
  for (const binder of binders) {
    for (const slot of binder.countedSlots ?? binder.slots) {
      if (!slot.tcgdexCardId || slot.quantity < 1) continue;
      // Gradate di voto diverso (o una gradata e una sciolta) non sono doppioni.
      const key = [
        slot.tcgdexCardId, slot.variant, slot.language, slot.condition, slot.gradingCompany, slot.grade,
      ].join('|');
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
      const { price } = slotPrice(slot, card, graded);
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
