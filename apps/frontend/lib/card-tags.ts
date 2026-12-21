import { API_URL } from "@/lib/auth";

export type CardTagGroup =
  | "category"
  | "type"
  | "mechanic"
  | "rarity"
  | "pokemon"
  | "illustrator"
  | "variant"
  | "regulation";

/** Tag automatico: etichetta da mostrare e parole con cui cercarlo. */
export type AutoCardTag = { key: string; label: string; group: CardTagGroup; query: string };

export type PersonalCardTag = { tag: string; tagKey: string };
export type PersonalTagSummary = PersonalCardTag & { count: number };

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.message;
    throw new Error(Array.isArray(message) ? message.join(", ") : (message ?? fallback));
  }
  return data as T;
}

/** Tag automatici di una carta del catalogo (pubblici). */
export async function fetchAutoCardTags(cardId: string): Promise<AutoCardTag[]> {
  const res = await fetch(`${API_URL}/catalog/cards/${encodeURIComponent(cardId)}/tags`);
  if (res.status === 404) return [];
  return readJson(res, "Tag non disponibili");
}

export async function fetchPersonalCardTags(cardId: string): Promise<PersonalCardTag[]> {
  const res = await fetch(`/api/card-tags/cards/${encodeURIComponent(cardId)}`);
  if (res.status === 401) return [];
  return readJson(res, "Tag personali non disponibili");
}

export async function fetchPersonalTagSummaries(): Promise<PersonalTagSummary[]> {
  const res = await fetch("/api/card-tags");
  if (res.status === 401) return [];
  return readJson(res, "Tag personali non disponibili");
}

export async function addPersonalCardTag(cardId: string, tag: string): Promise<PersonalCardTag[]> {
  const res = await fetch(`/api/card-tags/cards/${encodeURIComponent(cardId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tag }),
  });
  return readJson(res, "Impossibile aggiungere il tag");
}

export async function removePersonalCardTag(cardId: string, tag: string): Promise<PersonalCardTag[]> {
  const res = await fetch(
    `/api/card-tags/cards/${encodeURIComponent(cardId)}?${new URLSearchParams({ tag })}`,
    { method: "DELETE" },
  );
  return readJson(res, "Impossibile togliere il tag");
}

/** Link alla ricerca nel catalogo con le parole di un tag, nella lingua della carta. */
export function catalogSearchHref(query: string, cardId: string): string {
  const prefix = /^(it|ja|zh-tw|zh-cn):/.exec(cardId)?.[1];
  const search = new URLSearchParams({ q: query });
  if (prefix) search.set("lang", prefix);
  return `/catalogo?${search}`;
}
