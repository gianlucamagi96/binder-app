"use client";

import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { setCardOwned, useOwnedCards } from "@/lib/owned-cards";

/**
 * Spunta "Ce l'ho" sulla carta di una griglia: un clic la mette in "Le mie
 * carte", un altro la toglie. Compare solo quando le carte possedute sono
 * state caricate (`useLoadOwnedCards` nella pagina).
 */
export function OwnedToggle({ cardId, name }: { cardId: string; name: string }) {
  const { status, ids, pending } = useOwnedCards();
  const [failed, setFailed] = useState(false);
  if (status !== "ready") return null;

  const owned = ids.has(cardId);
  const busy = pending.has(cardId);
  const label = failed
    ? `Non riuscito: riprova a segnare ${name}`
    : owned
      ? `Ce l'hai: togli ${name} da «Le mie carte»`
      : `Ce l'ho: aggiungi ${name} a «Le mie carte»`;

  return (
    <button
      type="button"
      aria-pressed={owned}
      aria-label={label}
      title={label}
      disabled={busy}
      onClick={(event) => {
        event.stopPropagation();
        setFailed(false);
        setCardOwned(cardId, !owned).catch(() => setFailed(true));
      }}
      className={cn(
        "inline-flex h-8 w-8 items-center justify-center rounded-full border shadow-sm backdrop-blur transition-[opacity,background-color,transform] duration-150 active:scale-95 disabled:cursor-wait",
        owned
          ? "border-success/40 bg-success text-background hover:bg-success/85"
          : "border-dashed border-white/35 bg-background/70 text-foreground-secondary hover:border-solid hover:bg-surface-hover hover:text-foreground [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/tile:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100",
        failed && "border-danger/60 text-danger-foreground [@media(hover:hover)]:opacity-100",
        busy && "opacity-70",
      )}
    >
      {/* Due stati che non si confondono: "+" da segnare, ✓ verde posseduta. */}
      {owned ? (
        <Check className="h-4 w-4" strokeWidth={3} aria-hidden />
      ) : (
        <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden />
      )}
    </button>
  );
}
