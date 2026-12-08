"use client";

import { useCallback, useSyncExternalStore } from "react";
import { CATALOG_LANGUAGES, type CatalogLanguage } from "@/lib/catalog";

const CHANGE_EVENT = "binder:preference-change";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

/**
 * Preferenza di interfaccia salvata in localStorage (densità griglia,
 * sidebar compatta…). Sul server e al primo render vale `fallback`, così
 * l'HTML idratato coincide.
 */
export function usePersistentChoice<T extends string>(
  key: string,
  options: readonly T[],
  fallback: T,
): [T, (value: T) => void] {
  const stored = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const value = stored && (options as readonly string[]).includes(stored) ? (stored as T) : fallback;

  const setValue = useCallback(
    (next: T) => {
      try {
        localStorage.setItem(key, next);
      } catch {
        // modalità privata / quota: la scelta vale solo per questa sessione
      }
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [key],
  );

  return [value, setValue];
}

export type GridDensity = "comfortable" | "compact";

export function useGridDensity() {
  return usePersistentChoice<GridDensity>(
    "binder.grid.density",
    ["comfortable", "compact"] as const,
    "comfortable",
  );
}

export type BinderLayout = "spread" | "single";

/** Vista del binder su schermi larghi: doppia pagina affiancata o pagina singola. */
export function useBinderLayout() {
  return usePersistentChoice<BinderLayout>(
    "binder.layout",
    ["spread", "single"] as const,
    "spread",
  );
}

/** Lingua del catalogo scelta nella pagina Catalogo. */
export function useCatalogLanguage() {
  return usePersistentChoice<CatalogLanguage>("binder.catalog.lang", CATALOG_LANGUAGES, "en");
}
