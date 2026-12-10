"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";
import { animate, useMotionValue, useReducedMotion, type AnimationPlaybackControls } from "framer-motion";
import { useDrag } from "@use-gesture/react";
import type { BinderSlot, SlotOwnership } from "@/lib/binders";
import type { BinderView } from "@/hooks/useBinderPage";
import type { SlotInsertAnimation } from "@/lib/slot-insert";
import { REDUCED, SPRING } from "@/lib/motion";
import { BinderPageGrid, type SlotHighlight } from "@/components/BinderPageGrid";

/*
 * Sfoglio delle pagine guidato da un solo valore, `progress`:
 *   0 → pagina corrente a riposo
 *  +1 → pagina successiva a riposo (−1 → precedente)
 * Fino a metà (|p| = 0,5) ruota la pagina corrente fino a taglio; da lì in poi
 * entra quella nuova: è lo stesso sfoglio in due metà di prima, ma continuo,
 * così può seguire il dito e fermarsi o tornare indietro in qualsiasi punto.
 *
 * `progress` è un motion value e i livelli vengono dipinti scrivendo lo stile
 * direttamente sui nodi (via ref): durante il gesto e la molla React non
 * renderizza nulla. React rientra solo quando cambia QUALE pagina è montata.
 */

type Dir = 1 | -1;
type Layer = { key: string; view: BinderView };
type Layers = { base: Layer; target: { layer: Layer; dir: Dir } | null };
type Mode = "flip" | "fade" | "reduced";

export type PageFlipHandle = {
  next: () => void;
  prev: () => void;
};

/** Oltre l'ultima pagina (o in attesa dei dati) la pagina resiste e torna indietro. */
const RUBBER_MAX = 0.14;
const rubber = (amount: number) => RUBBER_MAX * (1 - Math.exp(-amount * 4));
/** Quanto "guarda avanti" la velocità di rilascio per decidere la pagina (s). */
const VELOCITY_LOOKAHEAD = 0.14;
/** Oltre questo spostamento (px) il gesto è uno sfoglio, non un tocco su una carta. */
const DRAG_CLICK_SLOP = 6;

const keyOf = (view: BinderView, spread: boolean) =>
  `${spread ? "s" : "p"}-${view.binder.page.pageNumber}`;

function paintLayer(
  style: CSSStyleDeclaration,
  role: "base" | "target",
  value: number,
  dir: Dir,
  mode: Mode,
) {
  const a = Math.min(Math.abs(value), 1);
  // Metà dello sfoglio in cui il livello è visibile, normalizzata 0 → 1.
  const t = role === "base" ? Math.min(a / 0.5, 1) : Math.max((a - 0.5) / 0.5, 0);
  const hidden = role === "base" ? t >= 1 : t <= 0;
  style.willChange = "transform, opacity";
  style.pointerEvents = role === "base" ? "" : "none";
  style.visibility = hidden ? "hidden" : "";
  if (hidden) return;

  if (mode === "reduced") {
    style.transform = "";
    style.opacity = String(role === "base" ? 1 - a : a);
    return;
  }
  if (mode === "fade") {
    // Doppia pagina: troppo larga per ruotare, sfuma e scorre un poco col dito.
    const shift = role === "base" ? -dir * a * 32 : dir * (1 - a) * 32;
    const scale = role === "base" ? 1 - 0.015 * t : 0.985 + 0.015 * t;
    style.transform = `translate3d(${shift}px,0,0) scale(${scale})`;
    style.opacity = String(role === "base" ? 1 - t : t);
    return;
  }
  // Come prima: chi esce ruota 0 → 90°, chi entra −90° → 0, opacità fino a 0,3.
  const angle = role === "base" ? dir * 90 * t : -dir * 90 * (1 - t);
  style.transform = `rotateY(${angle}deg)`;
  style.opacity = String(role === "base" ? 1 - 0.7 * t : 0.3 + 0.7 * t);
}

function clearLayer(style: CSSStyleDeclaration) {
  style.transform = "";
  style.opacity = "";
  style.visibility = "";
  style.willChange = "";
  style.pointerEvents = "";
}

export function BinderPageFlip({
  ref,
  view,
  spread = false,
  highlight = "all",
  locked = false,
  peekView,
  loadView,
  onCommit,
  onSlotClick,
  onAddToWishlist,
  wishlistPendingSlotId,
  insertAnimation,
  onInsertComplete,
  ownership,
}: {
  ref?: Ref<PageFlipHandle>;
  /** La vista corrente secondo i dati (pagina e, in doppia pagina, quella a destra). */
  view: BinderView;
  spread?: boolean;
  highlight?: SlotHighlight;
  /** Animazione di inserimento in corso: niente sfoglio. */
  locked?: boolean;
  peekView: (pageNumber: number) => BinderView | null;
  loadView: (pageNumber: number) => Promise<BinderView>;
  /** Lo sfoglio si è posato su una vista diversa da `view`. */
  onCommit: (view: BinderView) => void;
  onSlotClick: (slot: BinderSlot) => void;
  onAddToWishlist?: (slot: BinderSlot) => void;
  wishlistPendingSlotId?: string | null;
  insertAnimation?: SlotInsertAnimation | null;
  onInsertComplete?: () => void;
  ownership?: SlotOwnership;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  const mode: Mode = reduceMotion ? "reduced" : spread ? "fade" : "flip";
  const step = spread ? 2 : 1;
  const propsKey = keyOf(view, spread);

  const progress = useMotionValue(0);
  const [layers, setLayers] = useState<Layers>(() => ({
    base: { key: propsKey, view },
    target: null,
  }));

  // Stato "vivo" letto dai gestori di eventi e dalla molla, senza aspettare React.
  const layersRef = useRef(layers);
  const activeRef = useRef(false);
  const elsRef = useRef(new Map<string, HTMLDivElement>());
  const containerRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<AnimationPlaybackControls | null>(null);
  const widthRef = useRef(1);
  const movedRef = useRef(false);
  const loadingRef = useRef<number | null>(null);
  const modeRef = useRef(mode);
  const propsKeyRef = useRef(propsKey);
  const viewRef = useRef(view);
  const lockedRef = useRef(locked);
  const callbacksRef = useRef({ peekView, loadView, onCommit });
  useLayoutEffect(() => {
    modeRef.current = mode;
    propsKeyRef.current = propsKey;
    viewRef.current = view;
    lockedRef.current = locked;
    callbacksRef.current = { peekView, loadView, onCommit };
  });

  const paint = useCallback(() => {
    const { base, target } = layersRef.current;
    const value = progress.get();
    const dir: Dir = target?.dir ?? (value < 0 ? -1 : 1);
    for (const [key, el] of elsRef.current) {
      if (key === base.key) {
        if (activeRef.current) paintLayer(el.style, "base", value, dir, modeRef.current);
        else clearLayer(el.style);
      } else if (target && key === target.layer.key) {
        paintLayer(el.style, "target", value, dir, modeRef.current);
      } else {
        // Livello in uscita, non ancora smontato da React.
        el.style.visibility = "hidden";
      }
    }
  }, [progress]);

  useEffect(() => progress.on("change", paint), [progress, paint]);
  // Dopo ogni render (livelli montati o smontati) ridipinge col valore corrente.
  useLayoutEffect(paint);

  const setLayersNow = useCallback(
    (next: Layers) => {
      layersRef.current = next;
      setLayers(next);
      paint();
    },
    [paint],
  );

  /** La molla si è fermata: la pagina più vicina diventa quella a riposo. */
  const settle = useCallback(() => {
    animRef.current = null;
    const { base, target } = layersRef.current;
    const landed = target && Math.abs(progress.get()) >= 0.5 ? target.layer : base;
    activeRef.current = false;
    setLayersNow({ base: landed, target: null });
    progress.jump(0);
    // Uno sfoglio del dito (o uno annullato) porta i dati sulla pagina a schermo.
    if (landed.key !== propsKeyRef.current) callbacksRef.current.onCommit(landed.view);
  }, [progress, setLayersNow]);

  const animateTo = useCallback(
    (goal: number, velocity = 0) => {
      animRef.current?.stop();
      activeRef.current = true;
      const transition =
        modeRef.current === "reduced" ? REDUCED : { ...SPRING.page, velocity };
      animRef.current = animate(progress, goal, { ...transition, onComplete: settle });
    },
    [progress, settle],
  );

  /** Pagina ferma a metà (tocco che ha interrotto la molla): si posa sulla più vicina. */
  const releaseToNearest = useCallback(() => {
    if (!activeRef.current || animRef.current) return;
    const { target } = layersRef.current;
    if (!target && progress.get() === 0) {
      // Semplice tocco su una carta: niente da posare, nessun render.
      activeRef.current = false;
      paint();
      return;
    }
    animateTo(target && Math.abs(progress.get()) >= 0.5 ? target.dir : 0);
  }, [animateTo, paint, progress]);

  const stopAnimation = useCallback(() => {
    if (!animRef.current) return false;
    animRef.current.stop();
    animRef.current = null;
    return true;
  }, []);

  /** Pagina di partenza della vista che sta a `dir` dalla pagina a riposo. */
  const neighbourPage = useCallback(
    (dir: Dir) => {
      const { base } = layersRef.current;
      const page = base.view.binder.page.pageNumber + dir * step;
      const total = viewRef.current.binder.totalPages;
      return page >= 1 && page <= total ? page : null;
    },
    [step],
  );

  /**
   * Monta la pagina vicina nella direzione del gesto. Se è già in cache è
   * immediato; altrimenti la scarica e intanto la pagina resiste.
   */
  const ensureTarget = useCallback(
    (dir: Dir): boolean => {
      const { base, target } = layersRef.current;
      if (target?.dir === dir) return true;
      const page = neighbourPage(dir);
      if (page === null) {
        if (target) setLayersNow({ base, target: null });
        return false;
      }
      const ready = callbacksRef.current.peekView(page);
      if (ready) {
        setLayersNow({ base, target: { layer: { key: keyOf(ready, spread), view: ready }, dir } });
        return true;
      }
      if (loadingRef.current !== page) {
        loadingRef.current = page;
        callbacksRef.current
          .loadView(page)
          .catch(() => undefined)
          .finally(() => {
            if (loadingRef.current === page) loadingRef.current = null;
          });
      }
      if (target) setLayersNow({ base, target: null });
      return false;
    },
    [neighbourPage, setLayersNow, spread],
  );

  /** Frecce, pulsanti, tastiera: stesso sfoglio del dito, con la molla. */
  const navigate = useCallback(
    async (dir: Dir) => {
      if (lockedRef.current) return;
      // Uno sfoglio ancora in corso si chiude subito: premere di nuovo va avanti
      // dalla pagina d'arrivo, invece di essere ignorato.
      if (stopAnimation() || activeRef.current) {
        const { target } = layersRef.current;
        const sameWay = target !== null && (target.dir === dir || Math.abs(progress.get()) >= 0.5);
        progress.jump(target && sameWay ? target.dir : 0);
        settle();
      }
      const page = neighbourPage(dir);
      if (page === null) return;
      if (!callbacksRef.current.peekView(page)) {
        if (loadingRef.current !== null) return;
        loadingRef.current = page;
        try {
          await callbacksRef.current.loadView(page);
        } catch {
          return;
        } finally {
          loadingRef.current = null;
        }
        if (neighbourPage(dir) !== page) return;
      }
      if (ensureTarget(dir)) animateTo(dir);
    },
    [animateTo, ensureTarget, neighbourPage, progress, settle, stopAnimation],
  );

  useImperativeHandle(ref, () => ({ next: () => void navigate(1), prev: () => void navigate(-1) }), [
    navigate,
  ]);

  // La vista è cambiata da fuori (vai a pagina, aggiungi pagina, cerca uno
  // slot libero…): la si raggiunge con lo stesso sfoglio.
  const lastPropsKey = useRef(propsKey);
  useEffect(() => {
    if (lastPropsKey.current === propsKey) return;
    const previousKey = lastPropsKey.current;
    lastPropsKey.current = propsKey;
    const { base, target } = layersRef.current;
    if (propsKey === base.key || propsKey === target?.layer.key) return;

    const layer = { key: propsKey, view };
    const modeChanged = previousKey[0] !== propsKey[0];
    if (modeChanged || activeRef.current) {
      // Cambio singola/doppia o gesto in corso: si passa alla vista senza animare.
      stopAnimation();
      activeRef.current = false;
      progress.jump(0);
      setLayersNow({ base: layer, target: null });
      return;
    }
    const dir: Dir = view.binder.page.pageNumber > base.view.binder.page.pageNumber ? 1 : -1;
    setLayersNow({ base, target: { layer, dir } });
    animateTo(dir);
  }, [propsKey, view, animateTo, progress, setLayersNow, stopAnimation]);

  useEffect(() => () => animRef.current?.stop(), []);

  const bind = useDrag(
    ({ first, last, tap, offset: [ox], movement: [mx], velocity: [vx], direction: [dx], cancel }) => {
      if (lockedRef.current) {
        cancel();
        return;
      }
      if (first) {
        stopAnimation();
        activeRef.current = true;
      }
      if (Math.abs(mx) > DRAG_CLICK_SLOP) movedRef.current = true;
      if (tap) {
        // Tocco senza trascinare: se aveva fermato uno sfoglio, lo lascia posare.
        releaseToNearest();
        return;
      }

      const raw = Math.max(-1, Math.min(1, -ox / widthRef.current));
      const dir: Dir = raw < 0 ? -1 : 1;
      const hasTarget = raw !== 0 && ensureTarget(dir);
      const value = hasTarget ? raw : dir * rubber(Math.abs(raw));

      if (!last) {
        progress.set(value);
        return;
      }
      // Rilascio: la velocità proietta dove andrebbe la pagina per inerzia, e
      // si sceglie la pagina più vicina a quel punto.
      const velocity = (-dx * vx * 1000) / widthRef.current;
      const projected = value + velocity * VELOCITY_LOOKAHEAD;
      const goal = hasTarget && Math.abs(projected) > 0.5 && Math.sign(projected) === dir ? dir : 0;
      animateTo(goal, velocity);
    },
    {
      axis: "x",
      filterTaps: true,
      pointer: { keys: false },
      // Riprende da dove si trova la pagina: un gesto che interrompe la molla non salta.
      from: () => {
        widthRef.current = Math.max(containerRef.current?.clientWidth ?? 1, 1);
        return [-progress.get() * widthRef.current, 0];
      },
    },
  );
  const handlers = bind();

  const gridProps = {
    cols: view.binder.cols,
    onSlotClick,
    onAddToWishlist,
    wishlistPendingSlotId,
    insertAnimation,
    onInsertComplete,
    highlight,
    ownership,
  };

  // La pagina corrente usa sempre i dati più freschi (spunte, inserimenti).
  const contentOf = (layer: Layer) => (layer.key === propsKey ? view : layer.view);
  const rendered = layers.target ? [layers.base, layers.target.layer] : [layers.base];

  return (
    <div
      ref={containerRef}
      {...handlers}
      onPointerDown={(event) => {
        // Un tocco ferma la pagina dov'è e ne prende il controllo.
        movedRef.current = stopAnimation();
        handlers.onPointerDown?.(event);
      }}
      // Rete di sicurezza: nessuna pagina resta ferma a metà dopo il rilascio.
      onPointerUp={releaseToNearest}
      onPointerCancel={releaseToNearest}
      onClickCapture={(event) => {
        // Il rilascio di uno sfoglio non deve aprire la carta sotto il dito.
        if (!movedRef.current) return;
        movedRef.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      className="grid w-full touch-pan-y select-none"
      style={{ perspective: mode === "flip" ? 1600 : undefined }}
    >
      {rendered.map((layer) => {
        const content = contentOf(layer);
        const isBase = layer.key === layers.base.key;
        return (
          <div
            key={layer.key}
            ref={(node) => {
              if (node) elsRef.current.set(layer.key, node);
              else elsRef.current.delete(layer.key);
            }}
            aria-hidden={isBase ? undefined : true}
            inert={isBase ? undefined : true}
            className="col-start-1 row-start-1 min-w-0 [backface-visibility:hidden]"
          >
            {spread ? (
              <SpreadPages view={content} gridProps={gridProps} />
            ) : (
              <BinderPageGrid
                {...gridProps}
                slots={content.binder.page.slots}
                pageNumber={content.binder.page.pageNumber}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function SpreadPages({
  view,
  gridProps,
}: {
  view: BinderView;
  gridProps: Omit<Parameters<typeof BinderPageGrid>[0], "slots">;
}) {
  const { cols } = gridProps;
  const slots = view.binder.page.slots;
  return (
    <div className="flex items-stretch justify-center">
      <div className="flex min-w-0 flex-1 justify-end">
        <BinderPageGrid {...gridProps} slots={slots} side="left" pageNumber={view.binder.page.pageNumber} />
      </div>
      {/* Dorso del raccoglitore */}
      <div
        className="relative w-5 shrink-0 bg-gradient-to-r from-[#0b0d12] via-[#1d212b] to-[#0b0d12] shadow-[inset_0_0_8px_rgba(0,0,0,0.8)]"
        aria-hidden
      />
      <div className="flex min-w-0 flex-1 justify-start">
        {view.facing ? (
          <BinderPageGrid
            {...gridProps}
            slots={view.facing.slots}
            side="right"
            pageNumber={view.facing.pageNumber}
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
  );
}
