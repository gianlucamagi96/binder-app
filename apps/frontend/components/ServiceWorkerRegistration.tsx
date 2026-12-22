"use client";

import { useEffect } from "react";

/**
 * Registra il service worker (public/sw.js), che mostra solo la schermata
 * "sei offline". Non in sviluppo: lì ricaricare deve sempre andare in rete.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => undefined);
  }, []);
  return null;
}
