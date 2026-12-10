/*
 * Token di movimento condivisi. Gli stessi valori vivono in globals.css
 * (--ease-out, --duration-*): qui servono a framer-motion e alla Web
 * Animations API, che non leggono le variabili CSS.
 */

/** Easing unico dell'app: parte deciso e si posa morbido. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const EASE_OUT_CSS = "cubic-bezier(0.22, 1, 0.36, 1)";

/** Durate in secondi (framer-motion). */
export const DURATION = {
  fast: 0.15,
  normal: 0.2,
  slow: 0.25,
} as const;

/**
 * Molle per i movimenti che seguono il dito: la durata non è fissa, dipende
 * da distanza e velocità con cui il gesto viene lasciato. Smorzamento ≥ 1
 * (nessun rimbalzo) perché una pagina che oscilla attorno al punto di arrivo
 * sembra molle, non leggera.
 */
export const SPRING = {
  /** Sfoglio pagina del binder (unità: avanzamento 0 → 1 dello sfoglio). */
  page: { type: "spring", stiffness: 340, damping: 38, mass: 1, restDelta: 0.001 },
  /** Apertura e chiusura del binder dalla griglia (layout morph). */
  sheet: { type: "spring", stiffness: 420, damping: 42, mass: 1 },
} as const;

/** Transizione quasi istantanea per prefers-reduced-motion. */
export const REDUCED = { duration: 0.12, ease: "linear" } as const;

export function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
