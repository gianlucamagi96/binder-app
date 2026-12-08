"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Più dialog possono essere aperti uno sopra l'altro (es. dettaglio carta
// sopra un binder): lo scroll della pagina si sblocca solo con l'ultimo.
let scrollLocks = 0;

function lockScroll() {
  scrollLocks += 1;
  if (scrollLocks === 1) document.documentElement.style.overflow = "hidden";
}

function unlockScroll() {
  scrollLocks = Math.max(0, scrollLocks - 1);
  if (scrollLocks === 0) document.documentElement.style.overflow = "";
}

type Size = "sm" | "md" | "lg" | "xl";

const SIZES: Record<Size, string> = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-3xl",
  xl: "sm:max-w-5xl",
};

/**
 * Finestra modale accessibile: bottom sheet su mobile, pannello centrato da
 * sm in su. Gestisce Esc, clic sullo sfondo, focus iniziale, ciclo del Tab
 * e ripristino del focus alla chiusura. `data-blocks-binder-keys` impedisce
 * alle frecce di sfogliare il binder sottostante.
 */
export function Dialog({
  onClose,
  labelledBy,
  label,
  size = "md",
  dismissible = true,
  className,
  children,
}: {
  onClose: () => void;
  labelledBy?: string;
  label?: string;
  size?: Size;
  /** Se falso, Esc e clic sullo sfondo non chiudono (es. salvataggio in corso). */
  dismissible?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);

  useEffect(() => {
    onCloseRef.current = onClose;
    dismissibleRef.current = dismissible;
  }, [onClose, dismissible]);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    lockScroll();
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>("[data-autofocus]") ?? panel;
    first?.focus({ preventScroll: true });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && dismissibleRef.current) onCloseRef.current();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      unlockScroll();
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

  function trapTab(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab" || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null,
    );
    if (items.length === 0) return;
    const firstItem = items[0];
    const lastItem = items[items.length - 1];
    if (event.shiftKey && document.activeElement === firstItem) {
      event.preventDefault();
      lastItem.focus();
    } else if (!event.shiftKey && document.activeElement === lastItem) {
      event.preventDefault();
      firstItem.focus();
    }
  }

  return (
    <div
      className="animate-fade-in fixed inset-0 z-[60] flex items-end justify-center bg-backdrop backdrop-blur-[2px] sm:items-center sm:p-6"
      data-blocks-binder-keys
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && dismissible) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        tabIndex={-1}
        onKeyDown={trapTab}
        className={cn(
          "animate-dialog-in scroll-thin relative flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-[var(--radius-xl)] border border-border bg-surface shadow-lg outline-none sm:rounded-[var(--radius-xl)]",
          SIZES[size],
          className,
        )}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {children}
      </div>
    </div>
  );
}

export function DialogClose({ onClose, className }: { onClose: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label="Chiudi"
      title="Chiudi (Esc)"
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-foreground-muted transition-colors duration-150 hover:bg-surface-hover hover:text-foreground",
        className,
      )}
    >
      <X className="h-[18px] w-[18px]" aria-hidden />
    </button>
  );
}

/** Maniglia visiva del bottom sheet su mobile. */
export function SheetHandle() {
  return (
    <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden>
      <div className="h-1 w-10 rounded-full bg-border-strong" />
    </div>
  );
}
