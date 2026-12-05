export type BinderValue = {
  id: string;
  name: string;
  type: string;
  copies: number;
  value: number;
  unpriced: number;
  checklist: {
    owned: number;
    total: number;
    missing: number;
    missingCost: number;
    missingUnpriced: number;
  } | null;
};

export type CollectionSummary = {
  value: number;
  copies: number;
  unpriced: number;
  binders: BinderValue[];
};

export type Duplicate = {
  cardId: string;
  name: string;
  setName: string;
  number: string;
  image: string | null;
  variant: string | null;
  language: string | null;
  condition: string | null;
  quantity: number;
  extra: number;
  extraValue: number | null;
  binders: string[];
};

export type ImportResult = {
  imported: number;
  pagesAdded: number;
  errors: { line: number; message: string }[];
  rejected: string[];
};

export const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.message;
    throw new Error(Array.isArray(message) ? message.join(", ") : (message ?? fallback));
  }
  return data as T;
}

export const fetchCollectionSummary = async () =>
  readJson<CollectionSummary>(
    await fetch("/api/collection/summary"),
    "Impossibile calcolare il valore della collezione",
  );

export const fetchDuplicates = async () =>
  readJson<Duplicate[]>(await fetch("/api/collection/duplicates"), "Impossibile caricare i doppioni");

export const importCollectionCsv = async (binderId: string, csv: string) =>
  readJson<ImportResult>(
    await fetch("/api/collection/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ binderId, csv }),
    }),
    "Importazione fallita",
  );
