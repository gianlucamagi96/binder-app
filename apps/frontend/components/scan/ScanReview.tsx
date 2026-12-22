"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, BookMarked, Check, Heart, Maximize2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Panel } from "@/components/ui/Panel";
import { Select } from "@/components/ui/Select";
import { CardImage } from "@/components/cards/CardImage";
import { CardDetailModal, type CardDetailAction } from "@/components/CardDetailModal";
import {
  CATALOG_LANGUAGES,
  CATALOG_LANGUAGE_INFO,
  catalogLanguageOf,
  searchCatalogCards,
  type CardSearchResult,
  type CatalogLanguage,
  type FeaturedCard,
} from "@/lib/catalog";
import type { BinderListItem } from "@/lib/binders";
import type { WishlistSummary } from "@/lib/wishlist";
import type { ScanBox, ScanCandidate } from "@/lib/scan/scan-api";
import { cardNumber, hasRarity, rarityTone } from "@/lib/card-display";
import { cn } from "@/lib/cn";

export type ReviewDetection = {
  key: string;
  box: ScanBox;
  cropUrl: string;
  ambiguous: boolean;
  candidates: ScanCandidate[];
  selected: ScanCandidate | null;
  accepted: boolean;
  removed: boolean;
};

/** Il dettaglio aperto da una carta della revisione, con l'azione da offrire. */
type OpenDetail = { card: FeaturedCard; action?: CardDetailAction };

export function ScanReview({
  detections,
  binders,
  bindersLoading,
  bindersError,
  pickerOpen,
  saving,
  saveError,
  onChange,
  onOpenPicker,
  onClosePicker,
  onSaveBinder,
  onCreateBinder,
  wishlists,
  wishlistsLoading,
  wishlistsError,
  wishlistPickerOpen,
  onOpenWishlistPicker,
  onCloseWishlistPicker,
  onSaveWishlist,
}: {
  detections: ReviewDetection[];
  binders: BinderListItem[];
  bindersLoading: boolean;
  bindersError: string | null;
  pickerOpen: boolean;
  saving: boolean;
  saveError: string | null;
  onChange: (next: ReviewDetection[]) => void;
  onOpenPicker: () => void;
  onClosePicker: () => void;
  onSaveBinder: (binderId: string) => void;
  onCreateBinder: () => void;
  wishlists: WishlistSummary[];
  wishlistsLoading: boolean;
  wishlistsError: string | null;
  wishlistPickerOpen: boolean;
  onOpenWishlistPicker: () => void;
  onCloseWishlistPicker: () => void;
  onSaveWishlist: (wishlistId: string) => void;
}) {
  const live = detections.filter((item) => !item.removed);
  const pending = live.filter((item) => !item.accepted);
  const accepted = live.filter((item) => item.accepted && item.selected);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [detail, setDetail] = useState<OpenDetail | null>(null);
  const [binderId, setBinderId] = useState("");
  const [chosenWishlistId, setWishlistId] = useState("");
  // Con una sola lista da fiera la si propone già scelta.
  const markets = wishlists.filter((list) => list.type === "MARKET");
  const wishlistId = chosenWishlistId || (markets.length === 1 ? markets[0].id : "");
  const current = pending.find((item) => item.key === focusKey) ?? pending[0] ?? null;
  const reviewing = current !== null;
  const position = current ? live.findIndex((item) => item.key === current.key) + 1 : 0;

  // Su smartphone il pulsante dell'assistente sale sopra la barra delle azioni.
  useEffect(() => {
    if (!reviewing) return;
    const root = document.documentElement;
    root.style.setProperty("--fab-lift", "4.5rem");
    return () => {
      root.style.removeProperty("--fab-lift");
    };
  }, [reviewing]);

  function patch(key: string, update: Partial<ReviewDetection>) {
    onChange(detections.map((item) => (item.key === key ? { ...item, ...update } : item)));
  }

  function toTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function accept(key: string, selected?: ScanCandidate) {
    patch(key, selected ? { selected, accepted: true } : { accepted: true });
    setDetail(null);
    toTop();
  }

  function acceptAll() {
    onChange(
      detections.map((item) =>
        !item.removed && !item.accepted && item.selected ? { ...item, accepted: true } : item,
      ),
    );
    toTop();
  }

  function reopen(key: string) {
    patch(key, { accepted: false });
    setFocusKey(key);
    toTop();
  }

  /** Il dettaglio di un candidato: da lì si conferma che è la carta della foto. */
  function openCandidate(item: ReviewDetection, candidate: ScanCandidate) {
    setDetail({
      card: candidateToCard(candidate),
      action: {
        label: "È questa",
        hint:
          live.length > 1
            ? "Confermi questa carta per la foto che stai rivedendo."
            : "Confermi che è la carta della foto.",
        onClick: () => accept(item.key, candidate),
      },
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      {live.length > 1 && (
        <DetectionStrip
          items={live}
          currentKey={current?.key ?? null}
          onPick={(item) => (item.accepted ? reopen(item.key) : setFocusKey(item.key))}
        />
      )}

      {current && (
        <ReviewCard
          key={current.key}
          item={current}
          position={live.length > 1 ? `${position} di ${live.length}` : null}
          onOpen={(candidate) => openCandidate(current, candidate)}
          onRemove={() => patch(current.key, { removed: true, accepted: false })}
        />
      )}

      {current && (
        <div className="sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-10 md:bottom-4">
          <div className="flex items-center gap-2 rounded-[var(--radius-lg)] border border-border bg-surface-elevated/95 p-2 shadow-lg backdrop-blur">
            <Button
              variant="ghost"
              aria-label="Scarta questa foto"
              title="Scarta"
              onClick={() => patch(current.key, { removed: true, accepted: false })}
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </Button>
            <Button
              variant="ember"
              className="flex-1"
              disabled={!current.selected}
              onClick={() => accept(current.key)}
            >
              <Check className="h-4 w-4" aria-hidden />
              È questa
            </Button>
            {pending.length > 1 && (
              <Button variant="secondary" onClick={acceptAll}>
                Tutte ({pending.length})
              </Button>
            )}
          </div>
        </div>
      )}

      {!reviewing && accepted.length === 0 && (
        <Panel className="p-5 text-sm text-foreground-muted">
          Hai scartato tutte le carte. Scatta un’altra foto per riprovare.
        </Panel>
      )}

      {!reviewing && accepted.length > 0 && (
        <Panel elevated className="flex flex-col gap-5 p-4 sm:p-5">
          <div>
            <h2 className="font-display text-xl font-semibold text-foreground">
              {accepted.length === 1 ? "Dove la metto?" : `Dove metto queste ${accepted.length} carte?`}
            </h2>
            <p className="mt-1 text-sm text-foreground-muted">
              Tocca una carta per i dettagli, oppure scegli dove inserirle.
            </p>
          </div>

          <ul className="flex flex-col gap-2">
            {accepted.map((item) => (
              <li
                key={item.key}
                className="flex items-center gap-3 rounded-[var(--radius-md)] border border-border bg-background p-2"
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  onClick={() => item.selected && setDetail({ card: candidateToCard(item.selected) })}
                >
                  <div className="card-radius relative aspect-[5/7] w-11 shrink-0 overflow-hidden bg-sunken">
                    <CardImage src={item.selected?.image ?? null} name={item.selected?.name ?? ""} sizes="3rem" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">{item.selected?.name}</p>
                    <p className="truncate text-xs text-foreground-muted">{item.selected && candidateLine(item.selected)}</p>
                  </div>
                </button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Cambia ${item.selected?.name ?? "la carta"}`}
                  title="Cambia"
                  onClick={() => reopen(item.key)}
                >
                  <Pencil className="h-4 w-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>

          <div className="grid gap-2 sm:grid-cols-3">
            <DestinationButton
              icon={<BookMarked className="h-5 w-5" aria-hidden />}
              label="Binder esistente"
              active={pickerOpen}
              disabled={saving}
              onClick={pickerOpen ? onClosePicker : onOpenPicker}
            />
            <DestinationButton
              icon={<Plus className="h-5 w-5" aria-hidden />}
              label="Nuovo binder"
              disabled={saving}
              onClick={onCreateBinder}
            />
            <DestinationButton
              icon={<Heart className="h-5 w-5" aria-hidden />}
              label="Wishlist"
              active={wishlistPickerOpen}
              disabled={saving}
              onClick={wishlistPickerOpen ? onCloseWishlistPicker : onOpenWishlistPicker}
            />
          </div>

          {pickerOpen && (
            <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-background p-3">
              <p className="text-xs text-foreground-muted">
                Binder liberi e di gioco; quelli di espansione se tutte le carte sono del loro set.
              </p>
              {bindersLoading && <p className="text-sm text-foreground-muted">Cerco i binder compatibili…</p>}
              {bindersError && <p className="text-sm text-danger-foreground">{bindersError}</p>}
              {!bindersLoading && !bindersError && binders.length === 0 && (
                <p className="text-sm text-foreground-muted">
                  Nessun binder compatibile. Creane uno nuovo con queste carte.
                </p>
              )}
              {!bindersLoading && binders.length > 0 && (
                <Select label="Binder" value={binderId} onChange={(event) => setBinderId(event.target.value)}>
                  <option value="">Seleziona un binder…</option>
                  {binders.map((binder) => (
                    <option key={binder.id} value={binder.id}>
                      {binder.name} · {binderLabel(binder)}
                    </option>
                  ))}
                </Select>
              )}
              {saveError && <p className="text-sm text-danger-foreground">{saveError}</p>}
              <Button variant="ember" disabled={!binderId || saving} onClick={() => onSaveBinder(binderId)}>
                {saving ? "Inserisco…" : "Inserisci nel binder"}
              </Button>
            </div>
          )}

          {wishlistPickerOpen && (
            <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-background p-3">
              {wishlistsLoading && <p className="text-sm text-foreground-muted">Carico le wishlist…</p>}
              {wishlistsError && <p className="text-sm text-danger-foreground">{wishlistsError}</p>}
              {!wishlistsLoading && !wishlistsError && wishlists.length === 0 && (
                <p className="text-sm text-foreground-muted">
                  Non hai ancora wishlist: creane una dalla pagina Wishlist.
                </p>
              )}
              {!wishlistsLoading && wishlists.length > 0 && (
                <Select label="Wishlist" value={wishlistId} onChange={(event) => setWishlistId(event.target.value)}>
                  <option value="">Seleziona una wishlist…</option>
                  {wishlists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.type === "MARKET" ? `${list.name} · fiera` : list.name}
                    </option>
                  ))}
                </Select>
              )}
              {saveError && <p className="text-sm text-danger-foreground">{saveError}</p>}
              <Button variant="ember" disabled={!wishlistId || saving} onClick={() => onSaveWishlist(wishlistId)}>
                {saving ? "Aggiungo…" : "Aggiungi alla wishlist"}
              </Button>
            </div>
          )}
        </Panel>
      )}

      {detail && (
        <CardDetailModal card={detail.card} primaryAction={detail.action} onClose={() => setDetail(null)} />
      )}
    </div>
  );
}

/** Le carte trovate nella foto: si passa dall'una all'altra, ✓ per quelle confermate. */
function DetectionStrip({
  items,
  currentKey,
  onPick,
}: {
  items: ReviewDetection[];
  currentKey: string | null;
  onPick: (item: ReviewDetection) => void;
}) {
  const done = items.filter((item) => item.accepted).length;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-medium text-foreground-muted">
        {items.length} carte nella foto · {done === 1 ? "1 confermata" : `${done} confermate`}
      </p>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {items.map((item, index) => {
          const isCurrent = item.key === currentKey;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onPick(item)}
              aria-current={isCurrent ? "true" : undefined}
              aria-label={
                item.accepted
                  ? `Carta ${index + 1}: ${item.selected?.name ?? ""}, confermata. Tocca per rivederla`
                  : `Carta ${index + 1}${item.selected ? `: ${item.selected.name}` : ""}`
              }
              className={cn(
                "relative w-12 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border-2 transition-colors",
                isCurrent ? "border-ember" : "border-transparent",
                item.accepted && "opacity-70",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.cropUrl} alt="" className="aspect-[5/7] w-full bg-black object-cover" />
              {item.accepted && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/45">
                  <Check className="h-5 w-5 text-success" aria-hidden />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ReviewCard({
  item,
  position,
  onOpen,
  onRemove,
}: {
  item: ReviewDetection;
  position: string | null;
  onOpen: (candidate: ScanCandidate) => void;
  onRemove: () => void;
}) {
  const match = item.selected;
  const alternatives = item.candidates.filter((candidate) => candidate.id !== match?.id);

  return (
    <Panel elevated className="flex flex-col gap-5 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow">{position ? `Carta ${position}` : "Carta riconosciuta"}</p>
        {item.ambiguous && alternatives.length > 0 && (
          <Badge tone="warning">
            <AlertTriangle className="h-3 w-3" aria-hidden />
            Controlla la ristampa
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-5">
        <figure className="flex min-w-0 flex-col gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.cropUrl}
            alt="La carta nella tua foto"
            className="card-radius aspect-[5/7] w-full border border-border bg-black object-contain"
          />
          <figcaption className="text-center text-xs text-foreground-muted">La tua foto</figcaption>
        </figure>
        <figure className="flex min-w-0 flex-col gap-2">
          {match ? (
            <button
              type="button"
              onClick={() => onOpen(match)}
              aria-label={`Dettagli di ${match.name}`}
              className="group card-radius relative aspect-[5/7] w-full overflow-hidden border border-ember/40 bg-sunken shadow-md transition-transform active:scale-[0.98]"
            >
              <CardImage src={match.image} name={match.name} priority sizes="(min-width: 640px) 18rem, 45vw" />
              <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-[11px] font-medium text-white backdrop-blur group-hover:bg-black/85">
                <Maximize2 className="h-3 w-3" aria-hidden />
                Dettagli
              </span>
            </button>
          ) : (
            <div className="card-radius flex aspect-[5/7] w-full items-center justify-center border border-dashed border-border-strong p-3 text-center text-xs text-foreground-muted">
              Nessun match nel catalogo
            </div>
          )}
          <figcaption className="text-center text-xs text-foreground-muted">Il match</figcaption>
        </figure>
      </div>

      {match && (
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-xl font-semibold leading-tight text-foreground">{match.name}</h2>
          <div className="flex flex-wrap gap-1.5">
            {match.set?.name && <Badge>{match.set.name}</Badge>}
            {candidateNumber(match) && <Badge mono>#{candidateNumber(match)}</Badge>}
            {hasRarity(match.rarity) && <Badge tone={rarityTone(match.rarity)}>{match.rarity}</Badge>}
            {match.lang && <Badge>{match.lang.toUpperCase()}</Badge>}
          </div>
        </div>
      )}

      {alternatives.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            {item.ambiguous ? "Ristampe simili: confronta set e numero" : "Oppure potrebbe essere"}
          </h3>
          <CandidateGrid candidates={alternatives} onOpen={onOpen} />
        </section>
      )}

      <CatalogSearch
        initialQuery={match?.name ?? ""}
        initialLang={match ? catalogLanguageOf(match.id) : "en"}
        startOpen={!match}
        onOpen={onOpen}
      />

      {!match && (
        <Button variant="ghost" size="sm" className="self-start" onClick={onRemove}>
          <Trash2 className="h-4 w-4" aria-hidden />
          Non è una carta, scartala
        </Button>
      )}
    </Panel>
  );
}

/** Ricerca a mano nel catalogo, partendo dal nome del match: trova le altre espansioni. */
function CatalogSearch({
  initialQuery,
  initialLang,
  startOpen,
  onOpen,
}: {
  initialQuery: string;
  initialLang: CatalogLanguage;
  startOpen: boolean;
  onOpen: (candidate: ScanCandidate) => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const [query, setQuery] = useState(initialQuery);
  const [lang, setLang] = useState<CatalogLanguage>(initialLang);
  const [state, setState] = useState<{
    key: string;
    results: ScanCandidate[];
    error: string | null;
  } | null>(null);
  const q = query.trim();
  const searchKey = `${lang}|${q}`;
  const searching = open && q.length >= 2 && state?.key !== searchKey;

  useEffect(() => {
    if (!open || q.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      searchCatalogCards(q, { limit: 12, lang })
        .then((page) => {
          if (cancelled) return;
          const results = page.items.map((result) => resultToCandidate(result, lang));
          setState({ key: searchKey, results, error: results.length === 0 ? "Nessuna carta trovata." : null });
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setState({
            key: searchKey,
            results: [],
            error: error instanceof Error ? error.message : "Ricerca non riuscita",
          });
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, q, lang, searchKey]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 self-start rounded-[var(--radius-md)] text-sm font-medium text-accent-text underline-offset-2 hover:underline"
      >
        <Search className="h-4 w-4" aria-hidden />
        Non è nessuna di queste? Cerca nel catalogo
      </button>
    );
  }

  const shown = state?.key === searchKey ? state : null;
  return (
    <section className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-background p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-end gap-2">
        <Input
          label="Cerca la carta"
          value={query}
          placeholder="Nome, espansione o numero"
          autoFocus={!startOpen}
          enterKeyHint="search"
          onChange={(event) => setQuery(event.target.value)}
        />
        <Select label="Lingua" value={lang} onChange={(event) => setLang(event.target.value as CatalogLanguage)}>
          {CATALOG_LANGUAGES.map((code) => (
            <option key={code} value={code}>
              {CATALOG_LANGUAGE_INFO[code].code}
            </option>
          ))}
        </Select>
      </div>
      {q.length < 2 && <p className="text-xs text-foreground-muted">Scrivi almeno 2 lettere.</p>}
      {searching && (
        <p className="text-xs text-foreground-muted" role="status">
          Cerco…
        </p>
      )}
      {shown?.error && <p className="text-sm text-foreground-muted">{shown.error}</p>}
      {shown && shown.results.length > 0 && <CandidateGrid candidates={shown.results} onOpen={onOpen} />}
    </section>
  );
}

function CandidateGrid({
  candidates,
  onOpen,
}: {
  candidates: ScanCandidate[];
  onOpen: (candidate: ScanCandidate) => void;
}) {
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {candidates.map((candidate) => (
        <li key={candidate.id}>
          <button
            type="button"
            onClick={() => onOpen(candidate)}
            className="flex w-full flex-col gap-1 rounded-[var(--radius-md)] p-1 text-left transition-colors hover:bg-surface-hover active:scale-[0.98]"
          >
            <div className="card-radius relative aspect-[5/7] w-full overflow-hidden bg-sunken">
              <CardImage src={candidate.image} name={candidate.name} sizes="(min-width: 640px) 9rem, 30vw" />
            </div>
            <span className="truncate text-[11px] font-medium text-foreground-secondary">
              {candidate.set?.name ?? candidate.name}
            </span>
            <span className="truncate font-mono text-[10px] text-foreground-muted">
              {[candidateNumber(candidate) && `#${candidateNumber(candidate)}`, candidate.lang?.toUpperCase()]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function DestinationButton({
  icon,
  label,
  active = false,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={active}
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 rounded-[var(--radius-md)] border px-3 py-3 text-left text-sm font-medium transition-colors disabled:opacity-50 sm:flex-col sm:items-center sm:py-4 sm:text-center",
        active
          ? "border-ember/50 bg-ember-soft text-foreground"
          : "border-border bg-background text-foreground-secondary hover:border-border-strong hover:text-foreground",
      )}
    >
      <span className={active ? "text-ember" : "text-foreground-muted"}>{icon}</span>
      {label}
    </button>
  );
}

function candidateNumber(candidate: ScanCandidate) {
  return candidate.localId || cardNumber({ id: candidate.id, set: candidate.set });
}

function candidateLine(candidate: ScanCandidate) {
  const number = candidateNumber(candidate);
  return [candidate.set?.name ?? "Set", number && `#${number}`].filter(Boolean).join(" · ");
}

/** Per il dettaglio: rarità, PS e tipi arrivano dal catalogo all'apertura. */
function candidateToCard(candidate: ScanCandidate): FeaturedCard {
  return {
    id: candidate.id,
    name: candidate.name,
    image: candidate.image,
    rarity: "",
    hp: null,
    types: [],
    set: candidate.set ?? { id: "", name: "—" },
  };
}

function resultToCandidate(result: CardSearchResult, lang: CatalogLanguage): ScanCandidate {
  return {
    id: result.id,
    name: result.name,
    image: result.image,
    localId: cardNumber({ id: result.id, set: result.set }) ?? "",
    rarity: "",
    set: result.set ?? null,
    lang,
    confidence: 1,
  };
}

function binderLabel(binder: BinderListItem) {
  if (binder.type === "FREE") return "Libero";
  if (binder.type === "GAME") return "Gioco";
  if (binder.type === "EXPANSION") return "Espansione";
  if (binder.type === "COLLECTION") return "Le mie carte";
  return "Artista";
}
