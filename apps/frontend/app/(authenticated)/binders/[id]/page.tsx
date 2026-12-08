"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useParams, useRouter } from "next/navigation";
import { Heart, Plus, Settings, Sparkles, Trash2 } from "lucide-react";
import type { BinderSlot, SlotInput, SlotOwnership } from "@/lib/binders";
import { loadOwnedCards } from "@/lib/owned-cards";
import { addToWishlist, bulkWishlistFromBinder, ensureDefaultWishlistId } from "@/lib/wishlist";
import { useBinderPage } from "@/hooks/useBinderPage";
import { useBinderValue } from "@/hooks/useBinderValue";
import { BINDER_SPREAD_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { useBinderLayout } from "@/hooks/usePersistentChoice";
import { useSlotInsertOrchestrator } from "@/hooks/useSlotInsertOrchestrator";
import { BinderHeader } from "@/components/binder/BinderHeader";
import { SlotEditorModal } from "@/components/SlotEditorModal";
import { BinderPageNavigator } from "@/components/BinderPageNavigator";
import { PageContainer } from "@/components/PageContainer";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";

export default function BinderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const wide = useMediaQuery(BINDER_SPREAD_QUERY);
  const [layout, setLayout] = useBinderLayout();
  const spread = wide && layout === "spread";
  const {
    state,
    navigating,
    goTo,
    goNext,
    goPrev,
    goToFirstEmptySlot,
    addPage,
    saveSlot,
    patchSlotLocal,
    syncCardOwnership,
    revealSlotPage,
    removeBinder,
    reload,
  } = useBinderPage(params.id, { spread });
  const { insertAnimation, commitSlotChange, handleInsertComplete } =
    useSlotInsertOrchestrator({ patchSlotLocal, revealSlotPage });

  const [editingSlot, setEditingSlot] = useState<BinderSlot | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [wishlistPendingSlotId, setWishlistPendingSlotId] = useState<string | null>(null);
  const [bulkPending, setBulkPending] = useState(false);
  const [findingSlot, setFindingSlot] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<string | null>(null);
  const [markMode, setMarkMode] = useState(false);
  const [ownedPending, setOwnedPending] = useState<ReadonlySet<string>>(new Set());
  // Copie prima di "mancante": tornando "posseduta" si ritrovano (non 1).
  const copiesBeforeMissing = useRef(new Map<string, number>());

  const ready = state.status === "ready" ? state : null;
  const version = ready
    ? [ready.binder.page, ...(ready.facing ? [ready.facing] : [])]
        .flatMap((page) => page.slots)
        .map((s) => `${s.tcgdexCardId}:${s.quantity}:${s.variant}`)
        .join() +
      // Con spunte in salvataggio il server non è ancora aggiornato: si rilegge alla fine.
      `|${ownedPending.size}`
    : "";
  const { value, loading: valueLoading } = useBinderValue(params.id, version);

  async function handleDelete() {
    if (!confirm("Eliminare definitivamente questo binder? L'azione non si può annullare.")) return;
    setDeleting(true);
    await removeBinder();
    router.push("/binders");
  }

  async function handleAddToWishlist(slot: BinderSlot) {
    if (!slot.tcgdexCardId) return;
    setWishlistPendingSlotId(slot.id);
    setNotice(null);
    try {
      const wishlistId = await ensureDefaultWishlistId();
      await addToWishlist({ wishlistId, tcgdexCardId: slot.tcgdexCardId });
      setNotice(`${slot.card?.name ?? "Carta"} aggiunta alla wishlist`);
    } catch {
      setNotice("Impossibile aggiungere alla wishlist");
    } finally {
      setWishlistPendingSlotId(null);
    }
  }

  async function handleBulkWishlist() {
    setBulkPending(true);
    setNotice(null);
    try {
      const wishlistId = await ensureDefaultWishlistId();
      const result = await bulkWishlistFromBinder(wishlistId, params.id);
      if (result.total === 0) {
        setNotice("Nessuna carta mancante da aggiungere");
      } else if (result.added === 0) {
        setNotice(`Tutte le ${result.total} mancanti sono già in wishlist`);
      } else {
        setNotice(`Aggiunte ${result.added} di ${result.total} mancanti alla wishlist`);
      }
    } catch {
      setNotice("Impossibile aggiungere le mancanti alla wishlist");
    } finally {
      setBulkPending(false);
    }
  }

  // "Aggiungi carte": porta in vista il primo slot libero e apre l'editor.
  async function handleAddCards() {
    setFindingSlot(true);
    setNotice(null);
    try {
      const target = await goToFirstEmptySlot();
      if (target) setEditingSlot(target.slot);
      else setNotice("Nessuno slot libero: aggiungi una pagina per inserire altre carte.");
    } catch {
      setNotice("Impossibile trovare uno slot libero");
    } finally {
      setFindingSlot(false);
    }
  }

  async function handleSaveSlot(input: SlotInput) {
    if (!editingSlot) return;
    const previous = editingSlot;
    const updated = await saveSlot(editingSlot.id, input);
    setEditingSlot(null);
    if (updated.tcgdexCardId) {
      syncCardOwnership(updated.tcgdexCardId, updated.quantity >= 1, updated.id);
    }
    loadOwnedCards();
    await commitSlotChange(previous, updated);
  }

  function setPending(slotId: string, pending: boolean) {
    setOwnedPending((current) => {
      const next = new Set(current);
      if (pending) next.add(slotId);
      else next.delete(slotId);
      return next;
    });
  }

  // Una pagina con tutte le carte possedute merita un piccolo festeggiamento.
  function celebrateIfComplete(ownedSlotId: string) {
    if (!ready) return;
    const pages = [ready.binder.page, ...(ready.facing ? [ready.facing] : [])];
    const page = pages.find((p) => p.slots.some((s) => s.id === ownedSlotId));
    if (!page) return;
    const cards = page.slots.filter((s) => s.tcgdexCardId);
    const complete =
      cards.length > 0 && cards.every((s) => s.id === ownedSlotId || s.quantity >= 1);
    if (complete) setCelebration(`Pagina ${page.pageNumber} completa!`);
  }

  useEffect(() => {
    if (!celebration) return;
    const timer = window.setTimeout(() => setCelebration(null), 4000);
    return () => window.clearTimeout(timer);
  }, [celebration]);

  // Posseduta ↔ mancante: subito a schermo, poi salvata; se fallisce torna com'era.
  async function handleToggleOwned(slot: BinderSlot) {
    if (!slot.tcgdexCardId || ownedPending.has(slot.id)) return;
    const owned = slot.quantity >= 1;
    if (owned) copiesBeforeMissing.current.set(slot.id, slot.quantity);
    const quantity = owned ? 0 : (copiesBeforeMissing.current.get(slot.id) ?? 1);
    setPending(slot.id, true);
    setNotice(null);
    patchSlotLocal({ ...slot, quantity });
    try {
      patchSlotLocal(await saveSlot(slot.id, { quantity }));
      if (quantity >= 1) celebrateIfComplete(slot.id);
      // Posseduta vuol dire "Ce l'ho" in ogni binder: le altre tasche con la
      // stessa carta e le spunte del catalogo seguono.
      syncCardOwnership(slot.tcgdexCardId, quantity >= 1, slot.id);
      loadOwnedCards();
    } catch {
      patchSlotLocal(slot);
      setNotice(`Impossibile aggiornare ${slot.card?.name ?? "la carta"}. Riprova.`);
    } finally {
      setPending(slot.id, false);
    }
  }

  const ownership: SlotOwnership = {
    onToggle: (slot) => void handleToggleOwned(slot),
    pendingSlotIds: ownedPending,
    markMode,
  };

  function handleSlotClick(slot: BinderSlot) {
    if (insertAnimation) return;
    // In modalità "Segna" la carta cambia stato; le tasche vuote aprono l'editor.
    if (markMode && slot.tcgdexCardId) {
      void handleToggleOwned(slot);
      return;
    }
    setEditingSlot(slot);
  }

  const isChecklist =
    ready?.binder.type === "EXPANSION" || ready?.binder.type === "ARTIST";

  return (
    <PageContainer
      className="gap-6"
      // Spazio verticale sopra le pagine, per farle stare nello schermo.
      style={{ "--binder-chrome": "23rem" } as CSSProperties}
    >
      <Breadcrumbs
        items={[
          { label: "Binder", href: "/binders" },
          { label: ready ? ready.binder.name : "Binder" },
        ]}
      />

      {state.status === "loading" && (
        <div className="flex flex-col gap-6">
          <Skeleton className="h-11 w-80 max-w-full" />
          <div className="flex flex-wrap gap-6">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-24" />
            ))}
          </div>
          <Skeleton className="h-[28rem] w-full rounded-[var(--radius-xl)]" />
        </div>
      )}

      {ready && (
        <BinderHeader
          binder={ready.binder}
          value={value}
          valueLoading={valueLoading}
          actions={
            <>
              <Button
                variant="ember"
                onClick={handleAddCards}
                disabled={findingSlot || navigating || !!insertAnimation}
              >
                <Plus className="h-4 w-4" aria-hidden />
                {findingSlot ? "Cerco uno slot…" : "Aggiungi carte"}
              </Button>
              {isChecklist && (
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={handleBulkWishlist}
                  disabled={bulkPending}
                  aria-label="Aggiungi tutte le carte mancanti alla wishlist"
                  title="Mancanti in wishlist"
                >
                  <Heart className="h-4 w-4" aria-hidden />
                </Button>
              )}
              <ActionMenu
                label="Impostazioni del binder"
                icon={<Settings aria-hidden />}
                items={[
                  {
                    label: deleting ? "Eliminazione…" : "Elimina binder",
                    icon: <Trash2 aria-hidden />,
                    tone: "danger",
                    disabled: deleting,
                    onSelect: handleDelete,
                  },
                ]}
              />
            </>
          }
        />
      )}

      {/* Sospeso in alto: si vede anche a pagina scorsa, sopra la griglia. */}
      {celebration && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(5rem+env(safe-area-inset-top))] z-40 flex justify-center px-4 md:top-20">
          <p
            role="status"
            className="animate-celebrate flex items-center gap-2 rounded-full border border-success/30 bg-surface/95 px-4 py-2 text-sm font-medium text-success shadow-lg backdrop-blur"
          >
            <Sparkles className="h-4 w-4" aria-hidden />
            {celebration}
          </p>
        </div>
      )}

      {notice && (
        <p
          role="status"
          className="animate-fade-in rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-sm text-foreground-secondary"
        >
          {notice}
        </p>
      )}

      {state.status === "error" && (
        <EmptyState
          tone="error"
          title="Impossibile caricare il binder"
          action={
            <Button variant="secondary" onClick={reload}>
              Riprova
            </Button>
          }
        />
      )}

      {ready && (
        <BinderPageNavigator
          binder={ready.binder}
          facing={ready.facing}
          spread={spread}
          canSpread={wide}
          layout={layout}
          onLayoutChange={setLayout}
          navigating={navigating}
          onNext={goNext}
          onPrev={goPrev}
          onGoTo={(page) => void goTo(page)}
          onAddPage={addPage}
          onSlotClick={handleSlotClick}
          ownership={ownership}
          onMarkModeChange={setMarkMode}
          onAddToWishlist={handleAddToWishlist}
          wishlistPendingSlotId={wishlistPendingSlotId}
          insertAnimation={insertAnimation}
          onInsertComplete={handleInsertComplete}
        />
      )}

      {editingSlot && (
        <SlotEditorModal
          slot={editingSlot}
          onClose={() => setEditingSlot(null)}
          onSave={handleSaveSlot}
        />
      )}
    </PageContainer>
  );
}
