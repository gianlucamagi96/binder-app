"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { DURATION, EASE_OUT, SPRING } from "@/lib/motion";
import type { BinderListItem } from "@/lib/binders";
import { BinderWorkspace } from "@/components/binder/BinderWorkspace";
import { DialogClose } from "@/components/ui/Dialog";

/** Il binder aperto dall'elenco: la stessa vista della pagina, sopra la libreria. */
export function BinderOverlay({
  binder,
  onClose,
}: {
  binder: BinderListItem;
  onClose: () => void;
}) {
  // Editor aperto o carta in volo: Esc e clic fuori non chiudono il binder.
  const [busy, setBusy] = useState(false);
  const [isMorphing, setIsMorphing] = useState(true);
  const backdropRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, busy]);

  function handleBackdropClick(event: React.MouseEvent<HTMLDivElement>) {
    if (event.target === backdropRef.current && !busy) onClose();
  }

  return (
    <motion.div
      ref={backdropRef}
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-label={binder.name}
      className="fixed inset-0 z-50 flex items-end justify-center bg-backdrop p-0 sm:items-stretch sm:p-0"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0.05 : DURATION.normal, ease: EASE_OUT }}
    >
      <motion.div
        layoutId={`binder-card-${binder.id}`}
        // Molla, non durata fissa: arriva veloce e si posa senza rimbalzi.
        transition={reduceMotion ? { duration: 0 } : SPRING.sheet}
        onLayoutAnimationStart={() => setIsMorphing(true)}
        onLayoutAnimationComplete={() => setIsMorphing(false)}
        style={{ "--binder-chrome": "22rem" } as CSSProperties}
        className={`flex max-h-[92dvh] w-full flex-1 flex-col gap-6 overflow-y-auto rounded-t-[var(--radius-xl)] border border-border bg-surface p-5 shadow-lg sm:max-h-none sm:rounded-none sm:border-0 sm:p-6 lg:px-10 lg:py-8 ${
          isMorphing && !reduceMotion ? "will-change-transform" : ""
        }`}
      >
        <div className="mx-auto flex w-full max-w-[var(--content-max)] flex-col gap-6">
          <BinderWorkspace
            binderId={binder.id}
            onDeleted={onClose}
            onBusyChange={setBusy}
            lead={() => (
              <div className="-mb-2 flex items-center justify-between gap-3">
                <p className="eyebrow">Binder</p>
                <DialogClose onClose={onClose} />
              </div>
            )}
          />
        </div>
      </motion.div>
    </motion.div>
  );
}
