"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BinderDetail, BinderSlot, SlotInput } from "@/lib/binders";
import { cardImageSources } from "@/lib/card-display";
import { AFTER_PAGE_FLIP_MS, delay } from "@/lib/slot-insert";

type BinderPage = BinderDetail["page"];

/** Quello che si vede: la pagina (o la coppia di pagine) a schermo. */
export type BinderView = { binder: BinderDetail; facing: BinderPage | null };

/** Stessa misura delle tasche in BinderSlotCell: il browser sceglie lo stesso file. */
const SLOT_IMAGE_SIZES = "(min-width: 1280px) 10rem, (min-width: 768px) 12rem, 30vw";

// Scarica (e decodifica) le immagini di una pagina prima che compaia: quando
// lo sfoglio la porta in vista le carte sono già pronte, senza dissolvenze.
const preloaded = new Set<string>();
function preloadPageImages(page: BinderPage) {
  for (const slot of page.slots) {
    const sources = cardImageSources(slot.card?.image ?? null);
    if (!sources || preloaded.has(sources.src)) continue;
    preloaded.add(sources.src);
    const img = new Image();
    img.decoding = "async";
    if (sources.srcSet) {
      img.sizes = SLOT_IMAGE_SIZES;
      img.srcset = sources.srcSet;
    }
    img.src = sources.src;
  }
}

type State =
  | { status: "loading" }
  | { status: "error" }
  // `facing` è la pagina di destra nella vista a doppia pagina (null se
  // la vista è singola o se la pagina di sinistra è l'ultima).
  | { status: "ready"; binder: BinderDetail; facing: BinderPage | null };

/** In doppia pagina le coppie sono (1,2), (3,4)…: la sinistra è sempre dispari. */
const spreadStart = (pageNumber: number) => (pageNumber % 2 === 1 ? pageNumber : pageNumber - 1);

// Centralizza fetch + paginazione di un binder: usato sia dalla pagina
// statica /binders/[id] sia dall'overlay animato aperto da /binders, così
// la logica di rete non è duplicata tra i due punti di accesso.
//
// Punto chiave per l'animazione di sfoglio: goTo() aspetta che i dati della
// pagina di destinazione siano arrivati PRIMA di aggiornare lo stato. Solo
// a quel punto pageNumber cambia, e solo allora AnimatePresence (nel
// componente di flip) vede una nuova key e fa scattare la rotazione. Questo
// evita di animare l'ingresso di una pagina ancora vuota/in caricamento.
export function useBinderPage(binderId: string, { spread = false }: { spread?: boolean } = {}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [navigating, setNavigating] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const navigatingRef = useRef(false);
  const spreadRef = useRef(spread);
  // Aggiornato prima degli altri effect, che lo leggono.
  useEffect(() => {
    spreadRef.current = spread;
  }, [spread]);

  // Pagine già scaricate (e richieste in corso): sfogliare avanti e indietro
  // non ripete le fetch, e le pagine vicine sono pronte prima del gesto.
  const cacheRef = useRef(new Map<number, BinderDetail>());
  const inflightRef = useRef(new Map<number, Promise<BinderDetail>>());

  const clearCache = useCallback(() => {
    cacheRef.current.clear();
    inflightRef.current.clear();
  }, []);

  useEffect(() => clearCache, [binderId, clearCache]);

  const fetchPage = useCallback(
    async (pageNumber: number): Promise<BinderDetail> => {
      const cached = cacheRef.current.get(pageNumber);
      if (cached) return cached;
      const pending = inflightRef.current.get(pageNumber);
      if (pending) return pending;
      const cache = cacheRef.current;
      const inflight = inflightRef.current;
      const request = fetch(`/api/binders/${binderId}?page=${pageNumber}`)
        .then((res) => {
          if (!res.ok) throw new Error("Impossibile caricare la pagina del binder");
          return res.json() as Promise<BinderDetail>;
        })
        .then((binder) => {
          // Una cache svuotata nel frattempo (pagina aggiunta, ricarica) non va ripopolata.
          if (inflight.get(pageNumber) === request) cache.set(pageNumber, binder);
          return binder;
        })
        .finally(() => {
          if (inflight.get(pageNumber) === request) inflight.delete(pageNumber);
        });
      inflight.set(pageNumber, request);
      return request;
    },
    [binderId],
  );

  /** La vista che parte da `pageNumber`, se tutte le sue pagine sono già in cache. */
  const peekView = useCallback((pageNumber: number): BinderView | null => {
    const left = spreadRef.current ? spreadStart(pageNumber) : pageNumber;
    const binder = cacheRef.current.get(left);
    if (!binder) return null;
    if (!spreadRef.current || left + 1 > binder.totalPages) return { binder, facing: null };
    const right = cacheRef.current.get(left + 1);
    return right ? { binder, facing: right.page } : null;
  }, []);

  // Carica la pagina richiesta e, in doppia pagina, quella affiancata.
  // `knownTotal` evita di chiedere una pagina oltre l'ultima.
  const fetchView = useCallback(
    async (
      pageNumber: number,
      knownTotal?: number,
    ): Promise<{ binder: BinderDetail; facing: BinderPage | null }> => {
      if (!spreadRef.current) {
        return { binder: await fetchPage(pageNumber), facing: null };
      }
      const left = spreadStart(pageNumber);
      if (knownTotal !== undefined) {
        const [binder, right] = await Promise.all([
          fetchPage(left),
          left + 1 <= knownTotal ? fetchPage(left + 1) : Promise.resolve(null),
        ]);
        return { binder, facing: right && left + 1 <= binder.totalPages ? right.page : null };
      }
      const binder = await fetchPage(left);
      const facing = left + 1 <= binder.totalPages ? (await fetchPage(left + 1)).page : null;
      return { binder, facing };
    },
    [fetchPage],
  );

  const load = useCallback(
    async (pageNumber: number) => {
      setState({ status: "loading" });
      clearCache();
      try {
        const usedSpread = spreadRef.current;
        let view = await fetchView(pageNumber);
        // La vista è cambiata (es. media query risolta dopo l'idratazione)
        // mentre la richiesta era in corso: riallinea prima di mostrare.
        if (usedSpread !== spreadRef.current) {
          view = await fetchView(view.binder.page.pageNumber, view.binder.totalPages);
        }
        setState({ status: "ready", ...view });
      } catch {
        setState({ status: "error" });
      }
    },
    [fetchView, clearCache],
  );

  useEffect(() => {
    void load(1);
    // Ricarica da capo solo quando cambia il binder, non ad ogni render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [binderId]);

  // Passando da pagina singola a doppia (o viceversa) riallinea la vista
  // sulla pagina corrente, senza mostrare di nuovo lo stato di caricamento.
  const spreadInitRef = useRef(true);
  useEffect(() => {
    if (spreadInitRef.current) {
      spreadInitRef.current = false;
      return;
    }
    const current = stateRef.current;
    if (current.status !== "ready" || navigatingRef.current) return;
    navigatingRef.current = true;
    fetchView(current.binder.page.pageNumber, current.binder.totalPages)
      .then((view) => setState({ status: "ready", ...view }))
      .catch(() => undefined)
      .finally(() => {
        navigatingRef.current = false;
      });
  }, [spread, fetchView]);

  const goTo = useCallback(
    async (pageNumber: number) => {
      // Blocca chiamate concorrenti: frecce/swipe ripetuti in rapida
      // successione potrebbero altrimenti far partire due fetch verso
      // pagine diverse e il flip finirebbe per mostrare quella "sbagliata"
      // se le risposte arrivano fuori ordine.
      if (navigatingRef.current) return;

      const current = stateRef.current;
      if (current.status !== "ready") return;
      if (pageNumber < 1 || pageNumber > current.binder.totalPages) return;
      const target = spreadRef.current ? spreadStart(pageNumber) : pageNumber;
      if (target === current.binder.page.pageNumber) return;

      navigatingRef.current = true;
      setNavigating(true);
      try {
        const view = await fetchView(target, current.binder.totalPages);
        setState({ status: "ready", ...view });
      } catch {
        // Navigazione fallita: resta sulla pagina corrente invece di rompere la vista.
      } finally {
        navigatingRef.current = false;
        setNavigating(false);
      }
    },
    [fetchView],
  );

  /** Scarica (o prende dalla cache) la vista che parte da `pageNumber`. */
  const loadView = useCallback(
    (pageNumber: number) => {
      const current = stateRef.current;
      return fetchView(pageNumber, current.status === "ready" ? current.binder.totalPages : undefined);
    },
    [fetchView],
  );

  /** Lo sfoglio è arrivato su `view`: diventa la vista corrente, senza fetch. */
  const showView = useCallback((view: BinderView) => {
    setState({ status: "ready", ...view });
  }, []);

  // Appena una vista è a schermo prepara quelle accanto (dati e immagini):
  // il dito che trascina la pagina trova subito la successiva sotto.
  const readyPage = state.status === "ready" ? state.binder.page.pageNumber : null;
  const readyTotal = state.status === "ready" ? state.binder.totalPages : null;
  useEffect(() => {
    if (readyPage === null || readyTotal === null) return;
    const step = spread ? 2 : 1;
    let cancelled = false;
    // Dopo il primo paint, quando il thread principale è libero.
    const hasIdle = typeof window.requestIdleCallback === "function";
    const prefetch = () => {
      for (const target of [readyPage + step, readyPage - step]) {
        if (target < 1 || target > readyTotal) continue;
        fetchView(target, readyTotal)
          .then((view) => {
            if (cancelled) return;
            preloadPageImages(view.binder.page);
            if (view.facing) preloadPageImages(view.facing);
          })
          .catch(() => undefined);
      }
    };
    const handle = hasIdle
      ? window.requestIdleCallback(prefetch, { timeout: 600 })
      : window.setTimeout(prefetch, 120);
    return () => {
      cancelled = true;
      if (hasIdle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, [readyPage, readyTotal, spread, fetchView]);

  // Applica una modifica alle pagine a schermo e a quelle in cache, così uno
  // sfoglio verso una pagina già scaricata non mostra dati vecchi.
  const patchCache = useCallback((patch: (page: BinderPage) => BinderPage) => {
    for (const [pageNumber, binder] of cacheRef.current) {
      cacheRef.current.set(pageNumber, { ...binder, page: patch(binder.page) });
    }
  }, []);

  const patchSlotLocal = useCallback((updated: BinderSlot) => {
    const patch = (page: BinderPage): BinderPage => ({
      ...page,
      slots: page.slots.map((slot) => (slot.id === updated.id ? updated : slot)),
    });
    patchCache(patch);
    setState((prev) => {
      if (prev.status !== "ready") return prev;
      return {
        status: "ready",
        binder: { ...prev.binder, page: patch(prev.binder.page) },
        facing: prev.facing ? patch(prev.facing) : null,
      };
    });
  }, [patchCache]);

  // Posseduta/mancante vale per carta, non per tasca: il server aggiorna tutte
  // le tasche con quella carta, qui si allineano quelle a schermo.
  const syncCardOwnership = useCallback(
    (cardId: string, owned: boolean, exceptSlotId: string) => {
      const patch = (page: BinderPage): BinderPage => ({
        ...page,
        slots: page.slots.map((slot) =>
          slot.id === exceptSlotId || slot.tcgdexCardId !== cardId
            ? slot
            : { ...slot, quantity: owned ? Math.max(slot.quantity, 1) : 0 },
        ),
      });
      patchCache(patch);
      setState((prev) => {
        if (prev.status !== "ready") return prev;
        return {
          status: "ready",
          binder: { ...prev.binder, page: patch(prev.binder.page) },
          facing: prev.facing ? patch(prev.facing) : null,
        };
      });
    },
    [patchCache],
  );

  // Salva e restituisce lo slot aggiornato senza ricaricare la pagina:
  // il chiamante orchestra l'animazione di inserimento, poi applica il patch.
  const saveSlot = useCallback(
    async (
      slotId: string,
      input: SlotInput,
    ): Promise<BinderSlot> => {
      const res = await fetch(`/api/binders/${binderId}/slots/${slotId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message ?? "Errore durante il salvataggio");
      }
      return res.json();
    },
    [binderId],
  );

  // Trova il primo slot vuoto (senza carta) nel binder, sfogliando le pagine
  // in ordine. Se non è sulla pagina corrente, naviga lì e attende lo sfoglio.
  const goToFirstEmptySlot = useCallback(async (): Promise<{
    slot: BinderSlot;
    pageNumber: number;
  } | null> => {
    const current = stateRef.current;
    if (current.status !== "ready") return null;

    const visible = [current.binder.page, ...(current.facing ? [current.facing] : [])];
    for (const page of visible) {
      const localEmpty = page.slots.find((slot) => !slot.tcgdexCardId);
      if (localEmpty) return { slot: localEmpty, pageNumber: page.pageNumber };
    }
    const visibleNumbers = visible.map((page) => page.pageNumber);

    for (let pageNumber = 1; pageNumber <= current.binder.totalPages; pageNumber += 1) {
      if (visibleNumbers.includes(pageNumber)) continue;

      const binder = await fetchPage(pageNumber);
      const empty = binder.page.slots.find((slot) => !slot.tcgdexCardId);
      if (!empty) continue;

      navigatingRef.current = true;
      setNavigating(true);
      try {
        setState({
          status: "ready",
          ...(spreadRef.current
            ? await fetchView(pageNumber, binder.totalPages)
            : { binder, facing: null }),
        });
      } finally {
        navigatingRef.current = false;
        setNavigating(false);
      }
      await delay(AFTER_PAGE_FLIP_MS);
      return { slot: empty, pageNumber };
    }

    return null;
  }, [fetchPage, fetchView]);

  // Se lo slot target non è sulla pagina visibile (es. dopo uno sfoglio
  // mentre il modal era aperto), porta in vista la pagina che lo contiene.
  const revealSlotPage = useCallback(
    async (slotId: string) => {
      const current = stateRef.current;
      if (current.status !== "ready") return;
      const visible = [current.binder.page, ...(current.facing ? [current.facing] : [])];
      if (visible.some((page) => page.slots.some((slot) => slot.id === slotId))) return;
      const visibleNumbers = visible.map((page) => page.pageNumber);

      for (let pageNumber = 1; pageNumber <= current.binder.totalPages; pageNumber += 1) {
        if (visibleNumbers.includes(pageNumber)) continue;
        const binder = await fetchPage(pageNumber);
        if (!binder.page.slots.some((slot) => slot.id === slotId)) continue;

        navigatingRef.current = true;
        setNavigating(true);
        try {
          setState({
            status: "ready",
            ...(spreadRef.current
              ? await fetchView(pageNumber, binder.totalPages)
              : { binder, facing: null }),
          });
        } finally {
          navigatingRef.current = false;
          setNavigating(false);
        }
        await delay(AFTER_PAGE_FLIP_MS);
        return;
      }
    },
    [fetchPage, fetchView],
  );

  const addPage = useCallback(async () => {
    // Riusa lo stesso guard/flag di navigazione: aggiungere una pagina
    // sposta comunque la vista sulla nuova ultima pagina, quindi deve
    // comportarsi come un "salto" e far scattare il flip come per goTo.
    if (navigatingRef.current) return;

    navigatingRef.current = true;
    setNavigating(true);
    try {
      const res = await fetch(`/api/binders/${binderId}/pages`, { method: "POST" });
      if (!res.ok) {
        throw new Error("Impossibile aggiungere la pagina");
      }
      const binder: BinderDetail = await res.json();
      // Il totale delle pagine è cambiato: le pagine in cache lo riportano vecchio.
      clearCache();
      cacheRef.current.set(binder.page.pageNumber, binder);
      const newPage = binder.page.pageNumber;
      if (spreadRef.current && spreadStart(newPage) !== newPage) {
        // La nuova pagina è a destra: serve anche quella di sinistra.
        const left = await fetchPage(spreadStart(newPage));
        setState({ status: "ready", binder: left, facing: binder.page });
      } else {
        setState({ status: "ready", binder, facing: null });
      }
    } catch {
      // Aggiunta fallita: resta sulla pagina corrente.
    } finally {
      navigatingRef.current = false;
      setNavigating(false);
    }
  }, [binderId, fetchPage, clearCache]);

  const removeBinder = useCallback(async () => {
    await fetch(`/api/binders/${binderId}`, { method: "DELETE" });
  }, [binderId]);

  const reload = useCallback(() => {
    const current = stateRef.current;
    void load(current.status === "ready" ? current.binder.page.pageNumber : 1);
  }, [load]);

  // Rilegge la vista a schermo senza lo stato di caricamento: dopo modifiche
  // fatte altrove (es. dal dettaglio di una carta) che possono toccare queste pagine.
  const refresh = useCallback(async () => {
    const current = stateRef.current;
    if (current.status !== "ready") return;
    clearCache();
    try {
      // Senza il totale noto: un inserimento può aver aggiunto pagine.
      const view = await fetchView(current.binder.page.pageNumber);
      setState({ status: "ready", ...view });
    } catch {
      // Resta la vista che c'era.
    }
  }, [fetchView, clearCache]);

  return {
    state,
    navigating,
    goTo,
    peekView,
    loadView,
    showView,
    goToFirstEmptySlot,
    revealSlotPage,
    addPage,
    saveSlot,
    patchSlotLocal,
    syncCardOwnership,
    removeBinder,
    reload,
    refresh,
  };
}
