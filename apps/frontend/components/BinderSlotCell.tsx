"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Check, Heart, Plus } from "lucide-react";
import type { BinderSlot, SlotOwnership } from "@/lib/binders";
import { slotState } from "@/lib/binders";
import { displayName } from "@/lib/catalog";
import { gradedBadge } from "@/lib/graded";
import type { SlotInsertAnimation } from "@/lib/slot-insert";
import { cn } from "@/lib/cn";
import { CardImage } from "@/components/cards/CardImage";

type Props = {
  slot: BinderSlot;
  onClick: () => void;
  onAddToWishlist?: (slot: BinderSlot) => void;
  wishlistPending?: boolean;
  insertAnimation?: SlotInsertAnimation | null;
  onInsertComplete?: () => void;
  /** Attenuato dal filtro "evidenzia" della toolbar. */
  dimmed?: boolean;
  /** Spunta posseduta/mancante e modalità "Segna". */
  ownership?: SlotOwnership;
};

const CARD_SIZES = "(min-width: 1280px) 10rem, (min-width: 768px) 12rem, 30vw";

export function BinderSlotCell({
  slot,
  onClick,
  onAddToWishlist,
  wishlistPending = false,
  insertAnimation = null,
  onInsertComplete,
  dimmed = false,
  ownership,
}: Props) {
  const reduceMotion = useReducedMotion();
  const state = slotState(slot);
  const isInserting = insertAnimation?.slotId === slot.id;
  const showWishlist = state === "missing" && !isInserting && onAddToWishlist && slot.tcgdexCardId;

  // Durante l'inserimento la tasca resta vuota e la carta scende dall'alto.
  const showCardFace = !isInserting && state !== "empty" && slot.card;
  const name = slot.card ? displayName(slot.card) : "carta";
  const graded =
    slot.card && slot.gradingCompany && slot.grade ? gradedBadge(slot.gradingCompany, slot.grade) : null;
  const markMode = Boolean(ownership?.markMode);
  const ownedPending = Boolean(ownership?.pendingSlotIds.has(slot.id));
  const showOwnedToggle = Boolean(ownership) && state !== "empty" && !isInserting;
  const label =
    state === "empty"
      ? "Slot vuoto: aggiungi una carta"
      : markMode
        ? state === "missing"
          ? `${name} — mancante: tocca per segnare «Ce l'ho»`
          : `${name} — ce l'hai: tocca per segnarla mancante`
        : state === "missing"
          ? `${name} — mancante`
          : `${name}${graded ? ` — ${graded}` : ""}${slot.quantity > 1 ? ` — ${slot.quantity} copie` : ""}`;

  return (
    <div
      className={cn(
        "group relative transition-opacity duration-200",
        dimmed && "opacity-25 hover:opacity-100 focus-within:opacity-100",
      )}
    >
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={label}
        className="relative block w-full rounded-[6%/4.3%] text-left transition-transform duration-150 active:scale-[0.98] focus-visible:outline-offset-4"
      >
        {/* Tasca: cornice chiara come un top loader, apertura in alto. */}
        <div
          className={cn(
            "relative aspect-[5/7] overflow-hidden rounded-[6%/4.3%] transition-[box-shadow,background-color] duration-200",
            state === "empty" && !isInserting
              ? "border border-dashed border-white/[0.12] bg-black/20 group-hover:border-accent-text/50 group-hover:bg-accent-soft"
              : "bg-white/[0.07] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1),0_6px_14px_-6px_rgba(0,0,0,0.6)] group-hover:bg-white/[0.12]",
          )}
        >
          {/* Area interna: overflow hidden così la carta "entra" nella tasca */}
          <div className="card-radius absolute inset-[3.5%] overflow-hidden">
            {isInserting && (
              <motion.div
                className="absolute inset-0 z-10 will-change-transform"
                initial={
                  reduceMotion
                    ? { y: "0%", opacity: 1 }
                    : { y: "-140%", opacity: 0.8, rotate: -3 }
                }
                animate={
                  reduceMotion
                    ? { y: "0%", opacity: 1, rotate: 0 }
                    : {
                        // Slide lungo dall'alto, poi un ultimo affondo nella tasca.
                        y: ["-140%", "10%", "0%"],
                        opacity: [0.8, 1, 1],
                        rotate: [-3, 0.6, 0],
                      }
                }
                transition={
                  reduceMotion
                    ? { duration: 0.01 }
                    : {
                        duration: 1.25,
                        times: [0, 0.72, 1],
                        ease: [
                          [0.4, 0, 0.2, 1],
                          [0.22, 1, 0.36, 1],
                        ],
                      }
                }
                onAnimationComplete={() => onInsertComplete?.()}
              >
                <CardImage
                  src={insertAnimation!.image}
                  name={insertAnimation!.name}
                  sizes={CARD_SIZES}
                  priority
                />
              </motion.div>
            )}

            {!isInserting && state === "empty" && (
              <div className="flex h-full w-full items-center justify-center text-foreground-muted transition-colors duration-150 group-hover:text-accent-text">
                <Plus
                  className="h-6 w-6 opacity-40 transition-opacity duration-150 group-hover:opacity-100"
                  strokeWidth={1.75}
                  aria-hidden
                />
              </div>
            )}

            {showCardFace && (
              <div
                className={cn(
                  "absolute inset-0 transition-[filter,opacity] duration-200",
                  state === "missing" &&
                    "opacity-45 grayscale group-hover:opacity-100 group-hover:grayscale-0",
                )}
              >
                <CardImage src={slot.card!.image} name={slot.card!.name} sizes={CARD_SIZES} />
              </div>
            )}
          </div>

          {/* Riflesso della plastica, solo sulle tasche piene. */}
          {state !== "empty" && (
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.08] via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
              aria-hidden
            />
          )}
        </div>
      </button>

      {showOwnedToggle && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            ownership!.onToggle(slot);
          }}
          disabled={ownedPending}
          aria-pressed={state === "owned"}
          aria-label={
            state === "owned"
              ? `${name}: ce l'hai. Segna come mancante`
              : `${name}: mancante. Segna «Ce l'ho»`
          }
          title={state === "owned" ? "Ce l'hai · segna come mancante" : "Ce l'ho"}
          className={cn(
            "absolute left-1.5 top-1.5 z-20 inline-flex h-7 w-7 items-center justify-center rounded-full border shadow-sm backdrop-blur transition-[opacity,transform,background-color] duration-150 active:scale-95 disabled:cursor-wait",
            state === "owned"
              ? "border-success/40 bg-success text-background hover:bg-success/85"
              : "border-dashed border-white/40 bg-black/65 text-white/80 hover:border-solid hover:bg-black/85 hover:text-white",
            // Fuori dalla modalità "Segna" compare al passaggio del mouse; sui
            // touch si usa la modalità "Segna".
            !markMode &&
              "pointer-events-none opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100 [@media(hover:hover)]:pointer-events-auto [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100",
            ownedPending && "opacity-70",
          )}
        >
          {state === "owned" ? (
            <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
          ) : (
            <Plus className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden />
          )}
        </button>
      )}

      {graded && !isInserting && (
        <span
          className="pointer-events-none absolute bottom-1.5 left-1.5 z-10 max-w-[calc(100%-2.5rem)] truncate rounded-full border border-ember/40 bg-black/80 px-1.5 py-px text-[10px] font-semibold tabular-nums text-ember shadow-sm backdrop-blur"
          aria-hidden
        >
          {graded}
        </span>
      )}

      {state === "owned" && slot.quantity > 1 && !isInserting && (
        <span
          className="pointer-events-none absolute bottom-1.5 right-1.5 z-10 rounded-full border border-white/10 bg-black/75 px-1.5 py-px font-mono text-[10px] font-medium tabular-nums text-white shadow-sm backdrop-blur"
          aria-hidden
        >
          ×{slot.quantity}
        </span>
      )}

      {showWishlist && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onAddToWishlist(slot);
          }}
          disabled={wishlistPending}
          aria-label={`Aggiungi ${name} alla wishlist`}
          title={`Aggiungi ${name} alla wishlist`}
          className="absolute right-1.5 top-1.5 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background/90 text-accent-text shadow-sm backdrop-blur transition-[opacity,transform,background-color] duration-150 hover:bg-accent-soft active:scale-95 disabled:opacity-50 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"
        >
          <Heart className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
        </button>
      )}
    </div>
  );
}
