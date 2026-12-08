"use client";

import { useCallback, useSyncExternalStore } from "react";

/** true quando la media query è soddisfatta; false sul server e al primo render. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (callback: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", callback);
      return () => list.removeEventListener("change", callback);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Da questa larghezza due pagine di binder affiancate restano leggibili. */
export const BINDER_SPREAD_QUERY = "(min-width: 1280px)";
