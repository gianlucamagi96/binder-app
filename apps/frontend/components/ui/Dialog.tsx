"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { animate, useMotionValue, type AnimationPlaybackControls, type MotionValue } from "framer-motion";
import { cn } from "@/lib/cn";
import { DURATION, EASE_OUT, REDUCED, SPRING, prefersReducedMotion } from "@/lib/motion";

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
  swipeToClose = false,
  className,
  children,
}: {
  onClose: () => void;
  labelledBy?: string;
  label?: string;
  size?: Size;
  /** Se falso, Esc e clic sullo sfondo non chiudono (es. salvataggio in corso). */
  dismissible?: boolean;
  /** Su touch si chiude trascinandolo verso il basso dalla cima del contenuto. */
  swipeToClose?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);

  useEffect(() => {
    onCloseRef.current = onClose;
    dismissibleRef.current = dismissible;
  }, [onClose, dismissible]);

  const dragY = useMotionValue(0);
  useSwipeToClose({
    enabled: swipeToClose,
    panelRef,
    backdropRef,
    y: dragY,
    canClose: () => dismissibleRef.current,
    onClose: () => onCloseRef.current(),
  });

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
      className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6"
      data-blocks-binder-keys
      onMouseDown={(event) => {
        const outside =
          event.target === event.currentTarget || event.target === backdropRef.current;
        if (outside && dismissible) onClose();
      }}
    >
      {/* Sfondo a parte: durante lo swipe sfuma lui, non il pannello. */}
      <div
        ref={backdropRef}
        className="animate-fade-in absolute inset-0 bg-backdrop backdrop-blur-[2px]"
        aria-hidden
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        tabIndex={-1}
        onKeyDown={trapTab}
        className={cn(
          "animate-dialog-in scroll-thin relative flex max-h-[92dvh] w-full flex-col overflow-y-auto overscroll-contain rounded-t-[var(--radius-xl)] border border-border bg-surface shadow-lg outline-none sm:rounded-[var(--radius-xl)]",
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

/** Trascinamento (px) oltre il quale il gesto è uno swipe e non un tocco. */
const SWIPE_SLOP = 6;
/** Velocità di rilascio (px/s) che chiude anche con uno swipe corto. */
const CLOSE_VELOCITY = 450;
/** Frazione dell'altezza del pannello oltre la quale il rilascio chiude. */
const CLOSE_FRACTION = 0.25;

/** C'è un contenitore scorrevole, tra il tocco e il pannello, non in cima? */
function scrolledAncestor(target: EventTarget | null, panel: HTMLElement) {
  for (let el = target as HTMLElement | null; el && el !== panel; el = el.parentElement) {
    if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight) return true;
  }
  return panel.scrollTop > 0;
}

/**
 * Chiusura del pannello con un trascinamento verso il basso: il pannello segue
 * il dito 1:1, lo sfondo sfuma, e al rilascio decide la velocità (uno swipe
 * leggero basta) o la distanza. Parte solo con il contenuto in cima, così lo
 * scroll interno resta quello di sempre. Stile scritto via motion value: nessun
 * render durante il gesto. Un nuovo tocco ferma l'animazione e la riprende.
 */
function useSwipeToClose({
  enabled,
  panelRef,
  backdropRef,
  y,
  canClose,
  onClose,
}: {
  enabled: boolean;
  panelRef: RefObject<HTMLDivElement | null>;
  backdropRef: RefObject<HTMLDivElement | null>;
  y: MotionValue<number>;
  canClose: () => boolean;
  onClose: () => void;
}) {
  const canCloseRef = useRef(canClose);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    canCloseRef.current = canClose;
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const panel = panelRef.current;
    if (!enabled || !panel) return;

    let anim: AnimationPlaybackControls | null = null;
    let closing = false;
    let tracking = false;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let samples: { y: number; t: number }[] = [];

    const paint = (value: number) => {
      const offset = Math.max(0, value);
      panel.style.transform = offset ? `translate3d(0,${offset}px,0)` : "";
      panel.style.willChange = offset ? "transform" : "";
      const backdrop = backdropRef.current;
      if (backdrop) {
        const progress = Math.min(offset / Math.max(panel.offsetHeight, 1), 1);
        backdrop.style.opacity = offset ? String(1 - progress) : "";
      }
    };
    const unsubscribe = y.on("change", paint);

    function onTouchStart(event: TouchEvent) {
      if (event.touches.length !== 1 || closing || !canCloseRef.current()) {
        tracking = false;
        return;
      }
      const touch = event.touches[0];
      const current = y.get();
      // Pannello già spostato (animazione in corso): il dito lo riprende da lì.
      if (anim) {
        anim.stop();
        anim = null;
      }
      tracking = current > 0 || !scrolledAncestor(event.target, panel!);
      dragging = current > 0;
      startX = touch.clientX;
      startY = touch.clientY - current;
      samples = [{ y: current, t: event.timeStamp }];
    }

    function onTouchMove(event: TouchEvent) {
      if (!tracking) return;
      const touch = event.touches[0];
      const dy = touch.clientY - startY;
      if (!dragging) {
        const dx = Math.abs(touch.clientX - startX);
        if (dy < -2 || dx > Math.abs(dy)) {
          // Verso l'alto o di lato: è scroll (o una riga orizzontale), non chiusura.
          tracking = false;
          return;
        }
        if (dy < SWIPE_SLOP) return;
        dragging = true;
        startY += SWIPE_SLOP; // niente scatto di 6 px all'aggancio
      }
      event.preventDefault();
      const offset = Math.max(0, touch.clientY - startY);
      y.set(offset);
      samples.push({ y: offset, t: event.timeStamp });
      if (samples.length > 5) samples.shift();
    }

    function onTouchEnd() {
      if (!tracking || !dragging) {
        tracking = false;
        return;
      }
      tracking = false;
      dragging = false;
      const first = samples[0];
      const last = samples[samples.length - 1];
      const elapsed = last.t - first.t;
      const velocity = elapsed > 0 ? ((last.y - first.y) / elapsed) * 1000 : 0;
      const offset = y.get();
      const height = panel!.offsetHeight;
      const reduce = prefersReducedMotion();

      if (velocity > CLOSE_VELOCITY || (offset > height * CLOSE_FRACTION && velocity > -CLOSE_VELOCITY)) {
        // Accompagna il pannello fuori dallo schermo, poi chiude davvero.
        closing = true;
        anim = animate(y, height + 24, {
          ...(reduce ? REDUCED : { duration: DURATION.normal, ease: EASE_OUT }),
          onComplete: () => onCloseRef.current(),
        });
        return;
      }
      anim = animate(y, 0, {
        ...(reduce ? REDUCED : { ...SPRING.sheet, velocity }),
        onComplete: () => {
          anim = null;
        },
      });
    }

    panel.addEventListener("touchstart", onTouchStart, { passive: true });
    // Non passivo: solo così si può fermare lo scroll mentre il pannello scende.
    panel.addEventListener("touchmove", onTouchMove, { passive: false });
    panel.addEventListener("touchend", onTouchEnd, { passive: true });
    panel.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      anim?.stop();
      unsubscribe();
      panel.removeEventListener("touchstart", onTouchStart);
      panel.removeEventListener("touchmove", onTouchMove);
      panel.removeEventListener("touchend", onTouchEnd);
      panel.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [enabled, panelRef, backdropRef, y]);
}
