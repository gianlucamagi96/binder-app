"use client";

import { useEffect, useSyncExternalStore } from "react";

/** Stato di una carta rispetto al binder personale "Le mie carte". */
export type CardOwnership = {
  cardId: string;
  /** La carta è in "Le mie carte" ("Ce l'ho"). */
  owned: boolean;
  collection: { binderId: string; pageNumber: number } | null;
  /** Altri binder in cui la carta risulta posseduta. */
  elsewhere: { binderId: string; name: string; quantity: number; pageNumber: number }[];
};

type OwnedState = {
  status: "idle" | "loading" | "ready" | "error";
  ids: ReadonlySet<string>;
  /** Carte con un "Ce l'ho" / "Non ce l'ho" in corso. */
  pending: ReadonlySet<string>;
};

// Stato condiviso tra le griglie e il dettaglio carta: una spunta data in un
// punto si vede subito anche negli altri.
const INITIAL: OwnedState = { status: "idle", ids: new Set(), pending: new Set() };
let state: OwnedState = INITIAL;
const listeners = new Set<() => void>();

function update(next: Partial<OwnedState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.message;
    throw new Error(Array.isArray(message) ? message.join(", ") : (message ?? fallback));
  }
  return data as T;
}

let loadRequest = 0;

/** Rilegge l'elenco delle carte in "Le mie carte"; durante il caricamento restano quelle note. */
export function loadOwnedCards() {
  const request = ++loadRequest;
  update({ status: state.status === "ready" ? "ready" : "loading" });
  fetch("/api/collection/owned")
    .then((res) => readJson<{ cardIds: string[] }>(res, "Carte possedute non disponibili"))
    .then(({ cardIds }) => {
      if (request === loadRequest) update({ status: "ready", ids: new Set(cardIds) });
    })
    .catch(() => {
      if (request === loadRequest && state.status !== "ready") update({ status: "error" });
    });
}

/** Stato condiviso delle carte possedute (senza caricarlo: vedi `useLoadOwnedCards`). */
export function useOwnedCards(): OwnedState {
  return useSyncExternalStore(subscribe, () => state, () => INITIAL);
}

/** Da usare una volta per pagina: carica (o aggiorna) le carte possedute. */
export function useLoadOwnedCards() {
  useEffect(() => {
    loadOwnedCards();
  }, []);
}

export async function fetchCardOwnership(cardId: string): Promise<CardOwnership> {
  return readJson<CardOwnership>(
    await fetch(`/api/collection/owned/${encodeURIComponent(cardId)}`),
    "Impossibile sapere se hai questa carta",
  );
}

function withCard(ids: ReadonlySet<string>, cardId: string, owned: boolean) {
  const next = new Set(ids);
  if (owned) next.add(cardId);
  else next.delete(cardId);
  return next;
}

/**
 * "Ce l'ho" (`owned: true`) mette la carta in "Le mie carte", "Non ce l'ho" la
 * toglie. L'interfaccia si aggiorna subito e torna indietro se il server
 * rifiuta.
 */
export async function setCardOwned(cardId: string, owned: boolean): Promise<CardOwnership> {
  const wasOwned = state.ids.has(cardId);
  update({
    ids: withCard(state.ids, cardId, owned),
    pending: withCard(state.pending, cardId, true),
  });
  try {
    const result = await readJson<CardOwnership>(
      await fetch(`/api/collection/owned/${encodeURIComponent(cardId)}`, {
        method: owned ? "PUT" : "DELETE",
      }),
      owned ? "Impossibile segnare la carta come posseduta" : "Impossibile togliere la carta",
    );
    update({ ids: withCard(state.ids, cardId, result.owned) });
    return result;
  } catch (error) {
    update({ ids: withCard(state.ids, cardId, wasOwned) });
    throw error;
  } finally {
    update({ pending: withCard(state.pending, cardId, false) });
  }
}
