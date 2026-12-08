"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useDrag } from "@use-gesture/react";
import { BookOpen, ChevronLeft, ChevronRight, File, ListChecks, Plus } from "lucide-react";
import type { BinderDetail, BinderSlot, SlotOwnership } from "@/lib/binders";
import { slotState } from "@/lib/binders";
import type { SlotInsertAnimation } from "@/lib/slot-insert";
import type { BinderLayout } from "@/hooks/usePersistentChoice";
import { BinderPageFlip } from "@/components/BinderPageFlip";
import type { SlotHighlight } from "@/components/BinderPageGrid";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";

type Props = {
  binder: BinderDetail;
  /** Pagina di destra, se la vista è a doppia pagina. */
  facing?: BinderDetail["page"] | null;
  /** La vista corrente è a doppia pagina. */
  spread?: boolean;
  /** Lo schermo è abbastanza largo da offrire la doppia pagina. */
  canSpread?: boolean;
  layout?: BinderLayout;
  onLayoutChange?: (layout: BinderLayout) => void;
  navigating: boolean;
  onNext: () => void;
  onPrev: () => void;
  onGoTo?: (pageNumber: number) => void;
  onAddPage: () => void;
  onSlotClick: (slot: BinderSlot) => void;
  onAddToWishlist?: (slot: BinderSlot) => void;
  wishlistPendingSlotId?: string | null;
  insertAnimation?: SlotInsertAnimation | null;
  onInsertComplete?: () => void;
  keyboardEnabled?: boolean;
  /** Spunta posseduta/mancante sulle carte. */
  ownership?: SlotOwnership;
  /** Accende o spegne la modalità "Segna". */
  onMarkModeChange?: (markMode: boolean) => void;
};

export function BinderPageNavigator({
  binder,
  facing = null,
  spread = false,
  canSpread = false,
  layout,
  onLayoutChange,
  navigating,
  onNext,
  onPrev,
  onGoTo,
  onAddPage,
  onSlotClick,
  onAddToWishlist,
  wishlistPendingSlotId,
  insertAnimation,
  onInsertComplete,
  keyboardEnabled = true,
  ownership,
  onMarkModeChange,
}: Props) {
  const [highlight, setHighlight] = useState<SlotHighlight>("all");

  useEffect(() => {
    if (!keyboardEnabled) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      // Le frecce servono ai campi di testo e alle finestre aperte sopra il binder.
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (document.querySelector("[data-blocks-binder-keys]")) return;
      if (event.key === "ArrowRight") onNext();
      if (event.key === "ArrowLeft") onPrev();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [keyboardEnabled, onNext, onPrev]);

  const bindDrag = useDrag(
    ({ swipe: [swipeX] }) => {
      if (swipeX === 1) onPrev();
      if (swipeX === -1) onNext();
    },
    { axis: "x", filterTaps: true, swipe: { distance: 50, velocity: 0.3 } },
  );

  const current = binder.page.pageNumber;
  const lastVisible = facing?.pageNumber ?? current;
  const canGoPrev = current > 1 && !navigating;
  const canGoNext = lastVisible < binder.totalPages && !navigating;
  const blocked = !!insertAnimation;
  const step = spread ? 2 : 1;
  const isChecklist = binder.type === "EXPANSION" || binder.type === "ARTIST";
  const markMode = Boolean(ownership?.markMode);
  // Il filtro serve dove ci sono carte mancanti: nelle checklist sempre, negli
  // altri binder quando qualcuna è stata segnata mancante o si sta segnando.
  const visibleSlots = [...binder.page.slots, ...(facing?.slots ?? [])];
  const showHighlight =
    isChecklist || markMode || visibleSlots.some((slot) => slotState(slot) === "missing");

  const jumpOptions = Array.from(
    { length: Math.ceil(binder.totalPages / step) },
    (_, i) => {
      const start = i * step + 1;
      const end = Math.min(start + step - 1, binder.totalPages);
      return { value: start, label: start === end ? `Pagina ${start}` : `Pagine ${start}–${end}` };
    },
  );

  // Precedente · pagina · successiva: in alto da tablet in su, su smartphone
  // nella barra sospesa in basso, dove arriva il pollice.
  const pagerControls = (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onPrev}
        disabled={!canGoPrev || blocked}
        aria-label={spread ? "Pagine precedenti" : "Pagina precedente"}
        title="Indietro (←)"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </Button>
      {onGoTo && binder.totalPages > step ? (
        <Select
          label="Vai alla pagina"
          srLabel
          compact
          value={current}
          disabled={navigating || blocked}
          onChange={(event) => onGoTo(Number(event.target.value))}
          className="border-transparent! bg-transparent! font-mono tabular-nums shadow-none!"
        >
          {jumpOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label} di {binder.totalPages}
            </option>
          ))}
        </Select>
      ) : (
        <span className="min-w-[7rem] px-2 text-center font-mono text-xs tabular-nums text-foreground-secondary">
          {lastVisible !== current
            ? `Pagine ${current}–${lastVisible}`
            : `Pagina ${current}`}{" "}
          di {binder.totalPages}
        </span>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onNext}
        disabled={!canGoNext || blocked}
        aria-label={spread ? "Pagine successive" : "Pagina successiva"}
        title="Avanti (→)"
      >
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Button>
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="hidden items-center gap-1 rounded-[var(--radius-md)] border border-border bg-surface p-0.5 md:flex">
          {pagerControls}
        </div>

        <div className="hidden md:block">
          <Button size="sm" variant="ghost" onClick={onAddPage} disabled={navigating || blocked}>
            <Plus className="h-4 w-4" aria-hidden />
            Pagina
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 md:ml-auto">
          {onMarkModeChange && (
            <Button
              size="sm"
              variant={markMode ? "primary" : "secondary"}
              onClick={() => onMarkModeChange(!markMode)}
              aria-pressed={markMode}
              disabled={blocked}
              title="Tocca le carte per segnarle possedute o mancanti"
            >
              <ListChecks className="h-4 w-4" aria-hidden />
              {markMode ? "Fine" : "Segna"}
            </Button>
          )}
          {showHighlight && (
            <SegmentedControl<SlotHighlight>
              label="Evidenzia carte"
              size="sm"
              value={highlight}
              onChange={setHighlight}
              options={[
                { value: "all", label: "Tutte" },
                { value: "owned", label: "Ce l'ho" },
                { value: "missing", label: "Mancanti" },
              ]}
            />
          )}
          {canSpread && layout && onLayoutChange && (
            <SegmentedControl<BinderLayout>
              label="Vista del binder"
              size="sm"
              value={layout}
              onChange={onLayoutChange}
              options={[
                { value: "single", label: <File aria-hidden />, title: "Pagina singola" },
                { value: "spread", label: <BookOpen aria-hidden />, title: "Doppia pagina" },
              ]}
            />
          )}
        </div>
      </div>

      {markMode && (
        <p
          role="status"
          className="animate-fade-in rounded-[var(--radius-md)] border border-accent-text/30 bg-accent-soft/60 px-3 py-2 text-sm text-foreground-secondary"
        >
          Tocca una carta per passare da <strong className="font-medium text-foreground">Ce l&apos;ho</strong>{" "}
          a <strong className="font-medium text-foreground">Mancante</strong> e viceversa. Le tasche vuote
          aprono ancora l&apos;editor.
        </p>
      )}

      <div {...bindDrag()} className="touch-pan-y">
        <BinderPageFlip
          pageNumber={current}
          cols={binder.cols}
          slots={binder.page.slots}
          facing={facing}
          spread={spread}
          highlight={highlight}
          onSlotClick={onSlotClick}
          onAddToWishlist={onAddToWishlist}
          wishlistPendingSlotId={wishlistPendingSlotId}
          insertAnimation={insertAnimation}
          onInsertComplete={onInsertComplete}
          ownership={ownership}
        />
      </div>

      {binder.totalPages > step && (
        <p className="hidden text-center text-xs text-foreground-muted [@media(hover:hover)]:block">
          Usa <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">←</kbd>{" "}
          <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">→</kbd> per
          sfogliare le pagine
        </p>
      )}

      {/* Su smartphone: barra a pillola sopra la navigazione, e spazio in fondo
          perché non copra l'ultima riga di carte. */}
      <div className="h-16 md:hidden" aria-hidden />
      <MobilePager>
        {pagerControls}
        <span className="mx-0.5 h-6 w-px bg-border" aria-hidden />
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onAddPage}
          disabled={navigating || blocked}
          aria-label="Aggiungi una pagina"
          title="Aggiungi una pagina"
        >
          <Plus className="h-4 w-4" aria-hidden />
        </Button>
      </MobilePager>
    </div>
  );
}

function MobilePager({ children }: { children: ReactNode }) {
  // Il pulsante dell'assistente sale sopra la barra finché questa è a schermo.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--fab-lift", "3.75rem");
    return () => {
      root.style.removeProperty("--fab-lift");
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-3 md:hidden">
      <div
        role="toolbar"
        aria-label="Pagine del binder"
        className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-border-strong/70 bg-surface/90 p-1 shadow-lg backdrop-blur-xl"
      >
        {children}
      </div>
    </div>
  );
}
