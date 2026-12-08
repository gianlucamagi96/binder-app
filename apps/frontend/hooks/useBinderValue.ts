"use client";

import { useEffect, useState } from "react";
import { fetchCollectionSummary, type BinderValue } from "@/lib/collection";

const RECALC_DELAY_MS = 400;

/**
 * Valore e checklist di un binder, dal riepilogo della collezione.
 * `version` cambia quando cambia il contenuto del binder e fa ricalcolare;
 * nel frattempo resta visibile l'ultimo valore noto. Il ricalcolo aspetta un
 * attimo: segnando molte carte di fila si rilegge il riepilogo una volta sola.
 */
export function useBinderValue(binderId: string, version: string) {
  const [result, setResult] = useState<{
    key: string;
    value: BinderValue | null;
  } | null>(null);
  const key = `${binderId}|${version}`;

  const firstLoad = result === null;
  useEffect(() => {
    let cancelled = false;
    const timeout = setTimeout(
      () => {
        fetchCollectionSummary()
          .then((summary) => {
            if (!cancelled) {
              setResult({ key, value: summary.binders.find((b) => b.id === binderId) ?? null });
            }
          })
          .catch(() => {
            if (!cancelled) setResult({ key, value: null });
          });
      },
      firstLoad ? 0 : RECALC_DELAY_MS,
    );
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
    // firstLoad decide solo il ritardo: non deve far ripartire la richiesta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [binderId, key]);

  const value = result?.value && result.value.id === binderId ? result.value : null;
  return { value, loading: result === null };
}
