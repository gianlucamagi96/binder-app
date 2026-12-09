"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { Check, GripVertical, MoreHorizontal, Pencil, RotateCcw, Trash2 } from "lucide-react";
import type { FeaturedCard } from "@/lib/catalog";
import { displayName } from "@/lib/catalog";
import { cardNumber } from "@/lib/card-display";
import { euro } from "@/lib/collection";
import { loadOwnedCards } from "@/lib/owned-cards";
import {
  PRIORITIES,
  removeFromWishlist,
  reorderWishlist,
  updateWishlistItem,
  type WishlistDetail,
  type WishlistItem,
  type WishlistPriority,
} from "@/lib/wishlist";
import { CardImage } from "@/components/cards/CardImage";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StatTile } from "@/components/ui/StatTile";
import { cn } from "@/lib/cn";

type StatusFilter = "todo" | "bought" | "all";
type PriorityFilter = "ALL" | WishlistPriority;
type SortKey = "priority" | "price-desc" | "price-asc" | "name";

const RANK: Record<WishlistPriority, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
const PRIORITY_TONE: Record<WishlistPriority, BadgeTone> = {
  HIGH: "ember",
  MEDIUM: "accent",
  LOW: "neutral",
};

/** Stesso ordine del server: priorità, ordine manuale, più recenti. */
function byPriority(a: WishlistItem, b: WishlistItem) {
  return (
    RANK[a.priority] - RANK[b.priority] ||
    a.position - b.position ||
    Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
}

const sum = (values: (number | null)[]) =>
  values.reduce<number>((total, value) => total + (value ?? 0), 0);

const itemName = (item: WishlistItem) => (item.card ? displayName(item.card) : item.tcgdexCardId);

/** "12,5" e "12.50" diventano 12.5; vuoto o non valido: null. */
function parsePrice(raw: string): number | null {
  const value = Number(raw.trim().replace(/\s|€/g, "").replace(",", "."));
  return raw.trim() !== "" && Number.isFinite(value) && value >= 0
    ? Math.round(value * 100) / 100
    : null;
}

export function MarketWishlistView({
  wishlist,
  onItemsChange,
  onOpenCard,
}: {
  wishlist: WishlistDetail;
  /** Aggiornamento a partire dallo stato più recente: più azioni insieme non si sovrascrivono. */
  onItemsChange: (update: (items: WishlistItem[]) => WishlistItem[]) => void;
  onOpenCard: (card: FeaturedCard) => void;
}) {
  const [status, setStatus] = useState<StatusFilter>("todo");
  const [priority, setPriority] = useState<PriorityFilter>("ALL");
  const [sort, setSort] = useState<SortKey>("priority");
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const items = wishlist.items;
  const latest = useRef(items);
  useEffect(() => {
    latest.current = items;
  }, [items]);
  const todo = items.filter((item) => !item.purchasedAt);
  const bought = items.filter((item) => item.purchasedAt);

  const totals = useMemo(() => {
    const comparable = bought.filter((item) => item.marketPrice !== null);
    return {
      market: sum(items.map((item) => item.marketPrice)),
      unpriced: items.filter((item) => item.marketPrice === null).length,
      toBuy: sum(todo.map((item) => item.marketPrice)),
      spent: sum(bought.map((item) => item.purchasePrice)),
      // Positivo: pagato meno del mercato.
      saved: sum(comparable.map((item) => (item.marketPrice ?? 0) - (item.purchasePrice ?? 0))),
      comparable: comparable.length,
    };
  }, [items, todo, bought]);

  const counts = {
    ALL: (status === "bought" ? bought : status === "todo" ? todo : items).length,
    ...Object.fromEntries(
      PRIORITIES.map(({ value }) => [
        value,
        (status === "bought" ? bought : status === "todo" ? todo : items).filter(
          (item) => item.priority === value,
        ).length,
      ]),
    ),
  } as Record<PriorityFilter, number>;

  function patchItem(updated: WishlistItem) {
    onItemsChange((current) =>
      current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)).sort(byPriority),
    );
  }

  function setBusy(id: string, busy: boolean) {
    setPending((current) => {
      const next = new Set(current);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function run(item: WishlistItem, action: () => Promise<void>, failure: string) {
    setBusy(item.id, true);
    setNotice(null);
    try {
      await action();
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : failure });
    } finally {
      setBusy(item.id, false);
    }
  }

  const changePriority = (item: WishlistItem, next: WishlistPriority) =>
    run(
      item,
      async () => {
        // Subito in fondo al nuovo livello (il server fa lo stesso); se fallisce torna com'era.
        const last = Math.max(-1, ...latest.current.map((i) => i.position));
        patchItem({ ...item, priority: next, position: last + 1 });
        try {
          patchItem(await updateWishlistItem(wishlist.id, item.id, { priority: next }));
        } catch (error) {
          patchItem(item);
          throw error;
        }
      },
      "Impossibile cambiare la priorità",
    );

  const buy = (item: WishlistItem, price: number) =>
    run(
      item,
      async () => {
        const updated = await updateWishlistItem(wishlist.id, item.id, { purchasePrice: price });
        patchItem(updated);
        setBuyingId(null);
        loadOwnedCards();
        setNotice({
          tone: "ok",
          text: `${itemName(item)} presa a ${euro.format(price)}: ora è tra le carte che hai.`,
        });
      },
      "Impossibile registrare l'acquisto",
    );

  const undoPurchase = (item: WishlistItem) =>
    run(
      item,
      async () => {
        patchItem(await updateWishlistItem(wishlist.id, item.id, { purchasePrice: null }));
        setNotice({
          tone: "ok",
          text: `Acquisto annullato. ${itemName(item)} resta segnata come "Ce l'ho": se non la hai, toglila da «Le mie carte».`,
        });
      },
      "Impossibile annullare l'acquisto",
    );

  const remove = (item: WishlistItem) =>
    run(
      item,
      async () => {
        await removeFromWishlist(wishlist.id, item.id);
        onItemsChange((current) => current.filter((i) => i.id !== item.id));
      },
      "Impossibile rimuovere la carta",
    );

  /**
   * Trascinamento dentro un livello: le carte da prendere di quel livello
   * prendono il nuovo ordine, poi ogni posizione diventa l'indice nella lista
   * (già ordinata per priorità), così l'ordine resta stabile. Si salva al rilascio.
   */
  function reorderLevel(level: WishlistPriority, levelOrder: WishlistItem[]) {
    onItemsChange((current) => {
      const inLevel = (item: WishlistItem) => item.priority === level && !item.purchasedAt;
      if (current.filter(inLevel).length !== levelOrder.length) return current;
      let next = 0;
      return current
        .map((item) => (inLevel(item) ? levelOrder[next++] : item))
        .map((item, position) => ({ ...item, position }));
    });
  }

  function saveOrder() {
    reorderWishlist(
      wishlist.id,
      latest.current.map((item) => item.id),
    ).catch(() => setNotice({ tone: "error", text: "Impossibile salvare il nuovo ordine. Riprova." }));
  }

  const visible = (status === "bought" ? bought : status === "todo" ? todo : items).filter(
    (item) => priority === "ALL" || item.priority === priority,
  );
  const sorted =
    sort === "priority"
      ? visible
      : [...visible].sort((a, b) => {
          if (sort === "name") return itemName(a).localeCompare(itemName(b), "it");
          // Senza prezzo in fondo in entrambi gli ordini.
          const pa = a.marketPrice ?? (sort === "price-desc" ? -Infinity : Infinity);
          const pb = b.marketPrice ?? (sort === "price-desc" ? -Infinity : Infinity);
          return sort === "price-desc" ? pb - pa : pa - pb;
        });

  const rowProps = (item: WishlistItem) => ({
    item,
    busy: pending.has(item.id),
    buying: buyingId === item.id,
    onOpenCard,
    onStartBuy: () => {
      setNotice(null);
      setBuyingId(item.id);
    },
    onCancelBuy: () => setBuyingId(null),
    onBuy: (price: number) => void buy(item, price),
    onUndo: () => void undoPurchase(item),
    onRemove: () => void remove(item),
    onPriority: (next: WishlistPriority) => void changePriority(item, next),
  });

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Valore di mercato"
          value={euro.format(totals.market)}
          hint={
            totals.unpriced > 0
              ? `${items.length} carte · ${totals.unpriced} senza prezzo`
              : `${items.length} cart${items.length === 1 ? "a" : "e"} · tendenza Cardmarket`
          }
          emphasis
        />
        <StatTile
          label="Da prendere"
          value={euro.format(totals.toBuy)}
          hint={`${todo.length} cart${todo.length === 1 ? "a" : "e"} ancora da trovare`}
        />
        <StatTile
          label="Speso"
          value={euro.format(totals.spent)}
          hint={`${bought.length} cart${bought.length === 1 ? "a presa" : "e prese"}`}
        />
        <StatTile
          label="Rispetto al mercato"
          value={
            totals.comparable === 0 ? (
              "—"
            ) : (
              <span className={totals.saved >= 0 ? "text-success" : "text-danger-foreground"}>
                {totals.saved >= 0 ? "−" : "+"}
                {euro.format(Math.abs(totals.saved))}
              </span>
            )
          }
          hint={
            totals.comparable === 0
              ? "Registra un acquisto per il confronto"
              : totals.saved >= 0
                ? "Risparmiati sulle carte prese"
                : "Pagati sopra il mercato"
          }
        />
      </dl>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            label="Stato"
            size="sm"
            value={status}
            onChange={setStatus}
            options={[
              { value: "todo", label: "Da prendere", count: todo.length },
              { value: "bought", label: "Prese", count: bought.length },
              { value: "all", label: "Tutte", count: items.length },
            ]}
          />
          <SegmentedControl
            label="Priorità"
            size="sm"
            value={priority}
            onChange={setPriority}
            options={[
              { value: "ALL", label: "Ogni priorità" },
              ...PRIORITIES.map(({ value, label }) => ({ value, label, count: counts[value] })),
            ]}
          />
        </div>
        <div className="w-full sm:w-56">
          <Select
            label="Ordina per"
            srLabel
            compact
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
          >
            <option value="priority">Priorità e ordine manuale</option>
            <option value="price-desc">Prezzo: dal più alto</option>
            <option value="price-asc">Prezzo: dal più basso</option>
            <option value="name">Nome</option>
          </Select>
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className={cn(
            "animate-fade-in rounded-[var(--radius-md)] border px-3 py-2 text-sm",
            notice.tone === "ok"
              ? "border-success/30 bg-success-soft text-success"
              : "border-danger/30 bg-danger-soft text-danger-foreground",
          )}
        >
          {notice.text}
        </p>
      )}

      {sorted.length === 0 && (
        <EmptyState
          title={
            status === "bought"
              ? "Nessuna carta presa"
              : status === "todo" && items.length > 0
                ? "Hai preso tutto!"
                : "Nessuna carta qui"
          }
          description={
            status === "bought"
              ? 'Quando compri una carta della lista, tocca "Presa" e scrivi quanto l\'hai pagata.'
              : "Cambia filtro, oppure aggiungi carte dal catalogo o dallo scanner."
          }
        />
      )}

      {sort === "priority" && sorted.length > 0 && (
        <div className="flex flex-col gap-6">
          {PRIORITIES.filter(({ value }) => priority === "ALL" || value === priority).map(
            ({ value: level, label }) => {
              const open = sorted.filter((item) => item.priority === level && !item.purchasedAt);
              if (open.length === 0) return null;
              return (
                <section key={level} className="flex flex-col gap-2" aria-label={`Priorità ${label}`}>
                  <h2 className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-foreground-muted">
                    <Badge tone={PRIORITY_TONE[level]}>{label}</Badge>
                    {open.length} da prendere
                    {open.length > 1 && (
                      <span className="hidden normal-case tracking-normal sm:inline">
                        · trascina <GripVertical className="inline h-3.5 w-3.5 align-[-2px]" aria-hidden /> per
                        riordinarle
                      </span>
                    )}
                  </h2>
                  <Reorder.Group
                    axis="y"
                    values={open}
                    onReorder={(next) => reorderLevel(level, next)}
                    className="flex flex-col gap-2"
                  >
                    {open.map((item) => (
                      <DraggableRow key={item.id} {...rowProps(item)} onDragEnd={saveOrder} />
                    ))}
                  </Reorder.Group>
                </section>
              );
            },
          )}
          {sorted.some((item) => item.purchasedAt) && (
            <section className="flex flex-col gap-2" aria-label="Prese">
              <h2 className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-foreground-muted">
                <Badge tone="success">Prese</Badge>
                {sorted.filter((item) => item.purchasedAt).length} cart
                {sorted.filter((item) => item.purchasedAt).length === 1 ? "a" : "e"}
              </h2>
              <ul className="flex flex-col gap-2">
                {sorted
                  .filter((item) => item.purchasedAt)
                  .map((item) => (
                    <li key={item.id}>
                      <MarketRow {...rowProps(item)} />
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {sort !== "priority" && sorted.length > 0 && (
        <ul className="flex flex-col gap-2">
          {sorted.map((item) => (
            <li key={item.id}>
              <MarketRow {...rowProps(item)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type RowProps = {
  item: WishlistItem;
  busy: boolean;
  buying: boolean;
  onOpenCard: (card: FeaturedCard) => void;
  onStartBuy: () => void;
  onCancelBuy: () => void;
  onBuy: (price: number) => void;
  onUndo: () => void;
  onRemove: () => void;
  onPriority: (priority: WishlistPriority) => void;
};

function DraggableRow({ onDragEnd, ...props }: RowProps & { onDragEnd: () => void }) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={props.item}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      // Solo spostamenti: quando la riga cambia altezza (modulo prezzo) non si deforma.
      layout="position"
      className="relative"
      whileDrag={{ scale: 1.01, zIndex: 10 }}
    >
      <MarketRow
        {...props}
        handle={
          <button
            type="button"
            aria-label={`Trascina ${itemName(props.item)} per cambiarne l'ordine`}
            title="Trascina per riordinare"
            onPointerDown={(event) => controls.start(event)}
            className="flex h-10 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-foreground-muted hover:text-foreground active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" aria-hidden />
          </button>
        }
      />
    </Reorder.Item>
  );
}

function MarketRow({
  item,
  busy,
  buying,
  handle,
  onOpenCard,
  onStartBuy,
  onCancelBuy,
  onBuy,
  onUndo,
  onRemove,
  onPriority,
}: RowProps & { handle?: React.ReactNode }) {
  const name = itemName(item);
  const number = item.card ? cardNumber(item.card) : null;
  const bought = item.purchasedAt !== null && item.purchasePrice !== null;
  const delta =
    bought && item.marketPrice !== null ? item.marketPrice - (item.purchasePrice ?? 0) : null;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-2.5 transition-opacity sm:p-3",
        busy && "opacity-60",
        bought && "bg-surface/60",
      )}
    >
      <div className="flex items-center gap-2 sm:gap-3">
        {handle}
        <button
          type="button"
          onClick={() => item.card && onOpenCard(item.card)}
          disabled={!item.card}
          aria-label={`Dettagli di ${name}`}
          className="card-radius relative aspect-[5/7] w-12 shrink-0 overflow-hidden bg-sunken shadow-card sm:w-14"
        >
          <CardImage src={item.card?.image ?? null} name={name} sizes="3.5rem" />
          {bought && (
            <span className="absolute inset-0 flex items-center justify-center bg-background/45">
              <Check className="h-5 w-5 text-success" aria-hidden />
            </span>
          )}
        </button>

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="truncate text-sm font-semibold text-foreground">{name}</p>
          <p className="truncate text-xs text-foreground-muted">
            {item.card?.set.name ?? "Espansione sconosciuta"}
            {number ? ` · ${number}` : ""}
          </p>
          <p className="text-xs tabular-nums text-foreground-secondary">
            {bought ? (
              <>
                Presa a <span className="font-semibold text-foreground">{euro.format(item.purchasePrice ?? 0)}</span>
                {delta !== null && Math.abs(delta) >= 0.01 && (
                  <span className={delta > 0 ? "text-success" : "text-danger-foreground"}>
                    {" "}
                    · {delta > 0 ? `${euro.format(delta)} sotto` : `${euro.format(-delta)} sopra`} il mercato
                  </span>
                )}
              </>
            ) : item.marketPrice !== null ? (
              <>
                Mercato <span className="font-semibold text-foreground">{euro.format(item.marketPrice)}</span>
              </>
            ) : (
              "Prezzo di mercato non disponibile"
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!bought && (
            <div className="hidden w-40 sm:block">
              <PrioritySelect item={item} disabled={busy} onChange={onPriority} />
            </div>
          )}
          {!bought && !buying && (
            <Button variant="ember" size="sm" onClick={onStartBuy} disabled={busy}>
              Presa
            </Button>
          )}
          <ActionMenu
            label={`Altre azioni per ${name}`}
            icon={<MoreHorizontal aria-hidden />}
            items={[
              ...(bought
                ? [
                    { label: "Modifica prezzo", icon: <Pencil aria-hidden />, onSelect: onStartBuy },
                    { label: "Annulla acquisto", icon: <RotateCcw aria-hidden />, onSelect: onUndo },
                  ]
                : []),
              {
                label: "Togli dalla lista",
                icon: <Trash2 aria-hidden />,
                tone: "danger" as const,
                onSelect: onRemove,
              },
            ]}
          />
        </div>
      </div>

      {!bought && (
        <div className="sm:hidden">
          <PrioritySelect item={item} disabled={busy} onChange={onPriority} />
        </div>
      )}

      {buying && (
        <PurchaseForm
          name={name}
          market={item.marketPrice}
          initial={item.purchasePrice}
          busy={busy}
          onCancel={onCancelBuy}
          onConfirm={onBuy}
        />
      )}
    </div>
  );
}

function PrioritySelect({
  item,
  disabled,
  onChange,
}: {
  item: WishlistItem;
  disabled: boolean;
  onChange: (priority: WishlistPriority) => void;
}) {
  return (
    <Select
      label={`Priorità di ${itemName(item)}`}
      srLabel
      compact
      value={item.priority}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as WishlistPriority)}
    >
      {PRIORITIES.map(({ value, label }) => (
        <option key={value} value={value}>
          Priorità {label.toLowerCase()}
        </option>
      ))}
    </Select>
  );
}

function PurchaseForm({
  name,
  market,
  initial,
  busy,
  onCancel,
  onConfirm,
}: {
  name: string;
  market: number | null;
  initial: number | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (price: number) => void;
}) {
  const [draft, setDraft] = useState(initial !== null ? initial.toFixed(2).replace(".", ",") : "");
  const [error, setError] = useState<string | null>(null);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const price = parsePrice(draft);
    if (price === null) {
      setError("Scrivi il prezzo pagato, es. 12,50");
      return;
    }
    onConfirm(price);
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-border bg-background p-3 sm:flex-row sm:items-end"
    >
      <div className="min-w-0 flex-1">
        <Input
          label={`Quanto hai pagato ${name}?`}
          inputMode="decimal"
          autoComplete="off"
          placeholder={market !== null ? `Mercato ${euro.format(market)}` : "Es. 12,50"}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          trailing={<span className="text-sm text-foreground-muted">€</span>}
          hint={error ?? "Diventerà anche \"Ce l'ho\" in «Le mie carte» e nei binder."}
          aria-invalid={error ? true : undefined}
          autoFocus
        />
      </div>
      <div className="flex gap-2">
        {market !== null && draft === "" && (
          <Button type="button" variant="secondary" size="sm" onClick={() => onConfirm(Math.round(market * 100) / 100)}
            disabled={busy}
          >
            Al prezzo di mercato
          </Button>
        )}
        <Button type="submit" variant="ember" size="sm" disabled={busy}>
          {busy ? "Salvo…" : "Conferma"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Annulla
        </Button>
      </div>
    </form>
  );
}
