"use client";

import { useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { BinderSlot, SlotOwnership } from "@/lib/binders";
import type { SlotInsertAnimation } from "@/lib/slot-insert";
import { BinderPageGrid, type SlotHighlight } from "@/components/BinderPageGrid";

// Durata di UNA metà dello sfoglio: la pagina uscente ruota 0→90° in questo
// tempo, poi (mode="wait" fa aspettare il completamento dell'uscita) quella
// entrante ruota -90°→0° nello stesso tempo. Il "click" percepito dello
// sfoglio dura quindi il doppio di questo valore.
const HALF_FLIP_DURATION = 0.22;

type Page = { pageNumber: number; slots: BinderSlot[] };

export function BinderPageFlip({
  pageNumber,
  cols,
  slots,
  facing,
  spread = false,
  highlight = "all",
  onSlotClick,
  onAddToWishlist,
  wishlistPendingSlotId,
  insertAnimation,
  onInsertComplete,
  ownership,
}: {
  pageNumber: number;
  cols: number;
  slots: BinderSlot[];
  /** Pagina di destra nella vista a doppia pagina. */
  facing?: Page | null;
  spread?: boolean;
  highlight?: SlotHighlight;
  onSlotClick: (slot: BinderSlot) => void;
  onAddToWishlist?: (slot: BinderSlot) => void;
  wishlistPendingSlotId?: string | null;
  insertAnimation?: SlotInsertAnimation | null;
  onInsertComplete?: () => void;
  ownership?: SlotOwnership;
}) {
  // will-change va applicato solo mentre l'animazione è davvero in corso:
  // fuori da quella finestra la classe viene rimossa per non forzare un
  // livello di compositing extra sul resto della pagina.
  const [isAnimating, setIsAnimating] = useState(false);
  // prefers-reduced-motion: niente rotazione 3D, solo un cambio di
  // contenuto quasi istantaneo (piccolo crossfade, non un salto secco).
  const reduceMotion = useReducedMotion();

  // La doppia pagina è larga: invece di ruotarla tutta, sfuma e scorre.
  const variants = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : spread
      ? {
          initial: { opacity: 0, scale: 0.985 },
          animate: { opacity: 1, scale: 1 },
          exit: { opacity: 0, scale: 0.985 },
        }
      : {
          initial: { rotateY: -90, opacity: 0.3 },
          animate: { rotateY: 0, opacity: 1 },
          exit: { rotateY: 90, opacity: 0.3 },
        };

  const gridProps = {
    cols,
    onSlotClick,
    onAddToWishlist,
    wishlistPendingSlotId,
    insertAnimation,
    onInsertComplete,
    highlight,
    ownership,
  };

  return (
    <div style={{ perspective: reduceMotion || spread ? undefined : 1600 }} className="w-full">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={`${spread ? "s" : "p"}-${pageNumber}`}
          initial={variants.initial}
          animate={variants.animate}
          exit={variants.exit}
          transition={{ duration: reduceMotion ? 0.1 : HALF_FLIP_DURATION, ease: "easeInOut" }}
          onAnimationStart={() => setIsAnimating(true)}
          onAnimationComplete={() => setIsAnimating(false)}
          style={
            reduceMotion || spread
              ? undefined
              : { transformStyle: "preserve-3d", backfaceVisibility: "hidden" }
          }
          className={isAnimating && !reduceMotion ? "will-change-transform" : undefined}
        >
          {spread ? (
            <div className="flex items-stretch justify-center">
              <div className="flex min-w-0 flex-1 justify-end">
                <BinderPageGrid {...gridProps} slots={slots} side="left" pageNumber={pageNumber} />
              </div>
              {/* Dorso del raccoglitore */}
              <div
                className="relative w-5 shrink-0 bg-gradient-to-r from-[#0b0d12] via-[#1d212b] to-[#0b0d12] shadow-[inset_0_0_8px_rgba(0,0,0,0.8)]"
                aria-hidden
              />
              <div className="flex min-w-0 flex-1 justify-start">
                {facing ? (
                  <BinderPageGrid
                    {...gridProps}
                    slots={facing.slots}
                    side="right"
                    pageNumber={facing.pageNumber}
                  />
                ) : (
                  <div
                    className="binder-fit binder-page relative flex w-full items-center justify-center rounded-l-md rounded-r-[var(--radius-xl)] p-4 opacity-60"
                    style={
                      {
                        "--binder-cols": cols,
                        "--binder-rows": Math.max(1, Math.ceil(slots.length / cols)),
                      } as CSSProperties
                    }
                  >
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-black/40 to-transparent"
                      aria-hidden
                    />
                    <p className="text-sm text-foreground-muted">Fine del binder</p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <BinderPageGrid {...gridProps} slots={slots} pageNumber={pageNumber} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
