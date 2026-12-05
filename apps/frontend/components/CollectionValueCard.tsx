"use client";

import { useEffect, useState } from "react";
import { euro, fetchCollectionSummary, type CollectionSummary } from "@/lib/collection";
import { Button } from "@/components/ui/Button";

export function CollectionValueCard() {
  const [summary, setSummary] = useState<CollectionSummary | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchCollectionSummary()
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="flex flex-col gap-4 rounded-[var(--radius-xl)] border border-border bg-surface p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium uppercase tracking-wider text-foreground-muted">
          Valore della collezione
        </p>
        <p className="font-mono text-2xl font-semibold text-foreground">
          {summary ? euro.format(summary.value) : failed ? "—" : "Calcolo..."}
        </p>
        <p className="text-sm text-foreground-muted">
          {summary
            ? `${summary.copies} carte possedute · stima da Cardmarket`
            : failed
              ? "Valore non disponibile al momento."
              : "La prima volta può richiedere qualche secondo."}
        </p>
      </div>
      <Button href="/collezione" variant="secondary">
        Dettagli, doppioni e CSV
      </Button>
    </section>
  );
}
