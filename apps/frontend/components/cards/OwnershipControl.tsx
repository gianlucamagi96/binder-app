"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { fetchCardOwnership, setCardOwned, type CardOwnership } from "@/lib/owned-cards";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; ownership: CardOwnership };

/**
 * "Ce l'ho" / "Non ce l'ho" nel dettaglio di una carta: la mette nel binder
 * personale "Le mie carte" o la toglie, e tutti gli altri binder seguono. Dice
 * anche dove si trova e in quali altri binder risulta posseduta.
 */
export function OwnershipControl({
  cardId,
  onChange,
}: {
  cardId: string;
  /** Dopo il salvataggio: chi contiene allinea ciò che mostra (es. le tasche del binder). */
  onChange?: (owned: boolean) => void;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchCardOwnership(cardId)
      .then((ownership) => {
        if (!cancelled) setState({ status: "ready", ownership });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [cardId]);

  async function choose(owned: boolean) {
    if (state.status !== "ready" || state.ownership.owned === owned || saving) return;
    const previous = state.ownership;
    setSaving(true);
    setError(null);
    // Subito la scelta, poi i dettagli (pagina) dal server.
    setState({ status: "ready", ownership: { ...previous, owned } });
    try {
      setState({ status: "ready", ownership: await setCardOwned(cardId, owned) });
      onChange?.(owned);
    } catch (err) {
      setState({ status: "ready", ownership: previous });
      setError(err instanceof Error ? err.message : "Operazione non riuscita");
    } finally {
      setSaving(false);
    }
  }

  const ownership = state.status === "ready" ? state.ownership : null;
  const disabled = !ownership || saving;

  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        aria-label="La possiedi?"
        className="grid grid-cols-2 gap-1 rounded-[var(--radius-md)] border border-border bg-sunken p-1"
      >
        <button
          type="button"
          aria-pressed={ownership?.owned ?? false}
          disabled={disabled}
          onClick={() => void choose(true)}
          className={cn(
            "inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-sm)] text-sm font-semibold transition-colors duration-150 disabled:cursor-default",
            ownership?.owned
              ? "bg-success text-background shadow-sm"
              : "text-foreground-secondary hover:bg-surface-hover hover:text-foreground",
          )}
        >
          <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden />
          Ce l&apos;ho
        </button>
        <button
          type="button"
          aria-pressed={ownership ? !ownership.owned : false}
          disabled={disabled}
          onClick={() => void choose(false)}
          className={cn(
            "inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-sm)] text-sm font-semibold transition-colors duration-150 disabled:cursor-default",
            ownership && !ownership.owned
              ? "bg-surface-elevated text-foreground shadow-sm ring-1 ring-border-strong"
              : "text-foreground-secondary hover:bg-surface-hover hover:text-foreground",
          )}
        >
          <X className="h-4 w-4" strokeWidth={2.5} aria-hidden />
          Non ce l&apos;ho
        </button>
      </div>

      <div className="min-h-5 text-xs text-foreground-muted" aria-live="polite">
        {state.status === "loading" && <span>Controllo la tua collezione…</span>}
        {state.status === "error" && (
          <span className="text-danger-foreground">
            Non riesco a sapere se hai questa carta. Riapri la scheda per riprovare.
          </span>
        )}
        {error && <span className="text-danger-foreground">{error}</span>}
        {ownership && !error && (
          <span>
            {ownership.owned ? (
              ownership.collection ? (
                <>
                  In{" "}
                  <Link
                    href={`/binders/${ownership.collection.binderId}`}
                    className="font-medium text-accent-text hover:underline"
                  >
                    Le mie carte
                  </Link>
                  , pagina {ownership.collection.pageNumber}.
                </>
              ) : (
                "Aggiunta a «Le mie carte»."
              )
            ) : (
              "Con «Ce l'ho» la metti in «Le mie carte» e risulta posseduta in tutti i tuoi binder."
            )}
            {ownership.elsewhere.length > 0 && (
              <>
                {" "}
                Ce l&apos;hai anche in{" "}
                {ownership.elsewhere.map((entry, index) => (
                  <span key={`${entry.binderId}-${entry.pageNumber}`}>
                    {index > 0 && ", "}
                    <Link
                      href={`/binders/${entry.binderId}`}
                      className="font-medium text-accent-text hover:underline"
                    >
                      {entry.name}
                    </Link>
                    {entry.quantity > 1 && ` (×${entry.quantity})`}
                  </span>
                ))}
                .
              </>
            )}
          </span>
        )}
      </div>
    </div>
  );
}
