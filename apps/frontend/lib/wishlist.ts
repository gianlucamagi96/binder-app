import type { FeaturedCard } from "@/lib/catalog";

/** STANDARD: lista desiderata. MARKET: lista da mercato o fiera. */
export type WishlistType = "STANDARD" | "MARKET";
export type WishlistPriority = "HIGH" | "MEDIUM" | "LOW";

export const PRIORITIES: { value: WishlistPriority; label: string }[] = [
  { value: "HIGH", label: "Alta" },
  { value: "MEDIUM", label: "Media" },
  { value: "LOW", label: "Bassa" },
];

export const priorityLabel = (priority: WishlistPriority) =>
  PRIORITIES.find((p) => p.value === priority)?.label ?? priority;

export type WishlistSummary = {
  id: string;
  name: string;
  type: WishlistType;
  createdAt: string;
  updatedAt: string;
  itemCount: number;
  purchasedCount: number;
  coverImages: string[];
};

export type WishlistItem = {
  id: string;
  wishlistId: string;
  tcgdexCardId: string;
  note: string | null;
  priority: WishlistPriority;
  position: number;
  /** Prezzo pagato in EUR; null finché la carta non è presa. */
  purchasePrice: number | null;
  purchasedAt: string | null;
  /** Tendenza Cardmarket in EUR; null se non disponibile. */
  marketPrice: number | null;
  createdAt: string;
  card: FeaturedCard | null;
};

export type WishlistDetail = {
  id: string;
  name: string;
  type: WishlistType;
  createdAt: string;
  updatedAt: string;
  items: WishlistItem[];
};

export type BulkWishlistResult = {
  added: number;
  total: number;
};

export async function fetchWishlists(): Promise<WishlistSummary[]> {
  const res = await fetch("/api/wishlists");
  if (!res.ok) throw new Error("Impossibile caricare le wishlist");
  return res.json();
}

export async function createWishlist(
  name: string,
  type: WishlistType = "STANDARD",
): Promise<WishlistSummary> {
  const res = await fetch("/api/wishlists", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, type }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.message ?? "Impossibile creare la wishlist");
  }
  return res.json();
}

export async function fetchWishlist(id: string): Promise<WishlistDetail> {
  const res = await fetch(`/api/wishlists/${id}`);
  if (!res.ok) throw new Error("Wishlist non trovata");
  return res.json();
}

export async function renameWishlist(id: string, name: string): Promise<void> {
  const res = await fetch(`/api/wishlists/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error("Impossibile rinominare la wishlist");
}

export async function deleteWishlist(id: string): Promise<void> {
  const res = await fetch(`/api/wishlists/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error("Impossibile eliminare la wishlist");
}

export async function addToWishlist(input: {
  wishlistId: string;
  tcgdexCardId: string;
  note?: string;
}): Promise<WishlistItem> {
  const res = await fetch(`/api/wishlists/${input.wishlistId}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tcgdexCardId: input.tcgdexCardId,
      note: input.note,
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.message ?? "Impossibile aggiungere alla wishlist");
  }
  return res.json();
}

export async function removeFromWishlist(
  wishlistId: string,
  itemId: string,
): Promise<void> {
  const res = await fetch(`/api/wishlists/${wishlistId}/items/${itemId}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Impossibile rimuovere dalla wishlist");
}

async function failure(res: Response, fallback: string): Promise<Error> {
  const data = await res.json().catch(() => null);
  const message = Array.isArray(data?.message) ? data.message[0] : data?.message;
  return new Error(typeof message === "string" ? message : fallback);
}

/** Priorità e/o prezzo pagato (null annulla l'acquisto). */
export async function updateWishlistItem(
  wishlistId: string,
  itemId: string,
  patch: { priority?: WishlistPriority; purchasePrice?: number | null },
): Promise<WishlistItem> {
  const res = await fetch(`/api/wishlists/${wishlistId}/items/${itemId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw await failure(res, "Impossibile aggiornare la carta");
  return res.json();
}

/** Salva l'ordine manuale: le voci prendono la posizione del loro indice. */
export async function reorderWishlist(wishlistId: string, itemIds: string[]): Promise<void> {
  const res = await fetch(`/api/wishlists/${wishlistId}/order`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemIds }),
  });
  if (!res.ok) throw await failure(res, "Impossibile salvare l'ordine");
}

export async function addManyToWishlist(
  wishlistId: string,
  tcgdexCardIds: string[],
): Promise<BulkWishlistResult & { excluded: number }> {
  const res = await fetch(`/api/wishlists/${wishlistId}/items/bulk`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tcgdexCardIds }),
  });
  if (!res.ok) throw await failure(res, "Impossibile aggiungere le carte");
  return res.json();
}

export async function bulkWishlistFromBinder(
  wishlistId: string,
  binderId: string,
): Promise<BulkWishlistResult> {
  const res = await fetch(
    `/api/wishlists/${wishlistId}/bulk-from-binder/${binderId}`,
    { method: "POST" },
  );
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.message ?? "Impossibile aggiungere le mancanti");
  }
  return res.json();
}

/** Prima wishlist normale dell'utente (non da fiera), oppure ne crea una. */
export async function ensureDefaultWishlistId(): Promise<string> {
  const list = (await fetchWishlists()).filter((w) => w.type !== "MARKET");
  if (list.length > 0) return list[0].id;
  const created = await createWishlist("Wishlist");
  return created.id;
}
