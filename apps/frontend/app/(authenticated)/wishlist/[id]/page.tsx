"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Camera, Pencil, Search, Trash2, X } from "lucide-react";
import type { WishlistDetail, WishlistItem } from "@/lib/wishlist";
import {
  deleteWishlist,
  fetchWishlist,
  removeFromWishlist,
  renameWishlist,
} from "@/lib/wishlist";
import { Card } from "@/components/Card";
import { CardGrid, CardGridSkeleton } from "@/components/cards/CardGrid";
import { DensityToggle } from "@/components/cards/DensityToggle";
import { useGridDensity } from "@/hooks/usePersistentChoice";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { CardDetailModal } from "@/components/CardDetailModal";
import { MarketWishlistView } from "@/components/wishlist/MarketWishlistView";
import { Badge } from "@/components/ui/Badge";
import { PageContainer } from "@/components/PageContainer";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import type { FeaturedCard } from "@/lib/catalog";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; wishlist: WishlistDetail };

export default function WishlistDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "loading" });
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [selectedCard, setSelectedCard] = useState<FeaturedCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [density, setDensity] = useGridDensity();

  const load = useCallback(() => {
    setState({ status: "loading" });
    fetchWishlist(params.id)
      .then((wishlist) => {
        setState({ status: "ready", wishlist });
        setNameDraft(wishlist.name);
      })
      .catch(() => setState({ status: "error" }));
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  const updateItems = useCallback(
    (update: (items: WishlistItem[]) => WishlistItem[]) =>
      setState((prev) =>
        prev.status === "ready"
          ? { status: "ready", wishlist: { ...prev.wishlist, items: update(prev.wishlist.items) } }
          : prev,
      ),
    [],
  );

  const market = state.status === "ready" && state.wishlist.type === "MARKET";

  // Ottimistica: la carta sparisce subito; se il server rifiuta torna al suo posto.
  async function handleRemove(itemId: string) {
    if (state.status !== "ready") return;
    const index = state.wishlist.items.findIndex((item) => item.id === itemId);
    const removed = state.wishlist.items[index];
    if (!removed) return;
    setRemovingId(itemId);
    updateItems((items) => items.filter((item) => item.id !== itemId));
    try {
      await removeFromWishlist(params.id, itemId);
    } catch {
      updateItems((items) =>
        items.some((item) => item.id === itemId)
          ? items
          : [...items.slice(0, index), removed, ...items.slice(index)],
      );
    } finally {
      setRemovingId(null);
    }
  }

  async function handleRename() {
    const trimmed = nameDraft.trim();
    if (!trimmed || state.status !== "ready") return;
    setBusy(true);
    try {
      await renameWishlist(params.id, trimmed);
      setState({
        status: "ready",
        wishlist: { ...state.wishlist, name: trimmed },
      });
      setRenaming(false);
    } catch {
      // keep editing
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (
      !confirm(
        "Eliminare definitivamente questa wishlist e tutte le sue carte?",
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await deleteWishlist(params.id);
      router.push("/wishlist");
    } catch {
      setBusy(false);
    }
  }

  return (
    <PageContainer className="gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <Breadcrumbs
            items={[
              { label: "Wishlist", href: "/wishlist" },
              { label: state.status === "ready" ? state.wishlist.name : "Wishlist" },
            ]}
          />

          {state.status === "loading" && <Skeleton className="h-8 w-48" />}

          {state.status === "ready" && !renaming && (
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-2xl font-semibold tracking-[-0.02em] text-foreground sm:text-[1.75rem]">
                {state.wishlist.name}
              </h1>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setRenaming(true)}
                aria-label="Rinomina"
                title="Rinomina"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </div>
          )}

          {state.status === "ready" && renaming && (
            <div className="flex max-w-md flex-col gap-2 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <Input
                  label="Nome"
                  value={nameDraft}
                  onChange={(event) => setNameDraft(event.target.value)}
                  autoFocus
                />
              </div>
              <Button variant="ember" size="sm" onClick={handleRename} disabled={busy}>
                Salva
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setRenaming(false);
                  setNameDraft(state.wishlist.name);
                }}
              >
                Annulla
              </Button>
            </div>
          )}

          {state.status === "ready" && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-foreground-muted">
              {market && <Badge tone="ember">Mercato / fiera</Badge>}
              {state.wishlist.items.length} cart
              {state.wishlist.items.length === 1 ? "a" : "e"}
            </p>
          )}
        </div>

        {state.status === "ready" && (
          <div className="flex flex-wrap items-center gap-2">
            {market && (
              <>
                <Button href="/catalogo" variant="secondary" size="sm">
                  <Search className="h-4 w-4" aria-hidden />
                  Cerca carte
                </Button>
                <Button href="/scan" variant="secondary" size="sm">
                  <Camera className="h-4 w-4" aria-hidden />
                  Scansiona
                </Button>
              </>
            )}
            {!market && state.wishlist.items.length > 0 && (
              <DensityToggle value={density} onChange={setDensity} />
            )}
            <Button variant="destructive" size="sm" onClick={handleDelete} disabled={busy}>
              <Trash2 className="h-4 w-4" aria-hidden />
              Elimina wishlist
            </Button>
          </div>
        )}
      </div>

      {state.status === "loading" && (
        <CardGridSkeleton count={6} density={density} />
      )}

      {state.status === "error" && (
        <EmptyState
          tone="error"
          title="Wishlist non trovata"
          action={
            <Button href="/wishlist" variant="secondary">
              Torna alle wishlist
            </Button>
          }
        />
      )}

      {state.status === "ready" && state.wishlist.items.length === 0 && (
        <EmptyState
          title={market ? "La lista per la fiera è vuota" : "Questa wishlist è vuota"}
          description={
            market
              ? "Aggiungi le carte che vuoi cercare dal catalogo (scegli questa lista nel dettaglio della carta) o dallo scanner: qui vedrai il loro valore di mercato e potrai segnare quanto le paghi."
              : "Aggiungi carte dal catalogo, dalla ricerca globale o dalle mancanti di un binder."
          }
          action={
            <Button href="/catalogo" variant="ember">
              Vai al catalogo
            </Button>
          }
        />
      )}

      {market && state.status === "ready" && state.wishlist.items.length > 0 && (
        <MarketWishlistView
          wishlist={state.wishlist}
          onItemsChange={updateItems}
          onOpenCard={setSelectedCard}
        />
      )}

      {!market && state.status === "ready" && state.wishlist.items.length > 0 && (
        <CardGrid density={density}>
          {state.wishlist.items.map((item) => {
            const removeLabel = `Rimuovi ${item.card?.name ?? item.tcgdexCardId} dalla wishlist`;
            const removeButton = (
              <button
                type="button"
                onClick={() => handleRemove(item.id)}
                disabled={removingId === item.id}
                aria-label={removeLabel}
                title={removeLabel}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background/95 text-foreground-muted shadow-sm transition-[opacity,color,background-color] duration-150 hover:bg-danger-soft hover:text-danger-foreground disabled:opacity-50 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/item:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            );
            return (
              <div key={item.id} className="group/item min-w-0">
                {item.card ? (
                  <Card
                    framed
                    card={item.card}
                    onClick={() => setSelectedCard(item.card)}
                    actions={removeButton}
                  />
                ) : (
                  <div className="relative">
                    <div className="card-radius flex aspect-[5/7] items-center justify-center border border-dashed border-border bg-sunken p-4 text-center font-mono text-xs text-foreground-muted">
                      {item.tcgdexCardId}
                    </div>
                    <div className="absolute right-1.5 top-1.5">{removeButton}</div>
                  </div>
                )}
              </div>
            );
          })}
        </CardGrid>
      )}

      {selectedCard && (
        <CardDetailModal card={selectedCard} onClose={() => setSelectedCard(null)} />
      )}
    </PageContainer>
  );
}
