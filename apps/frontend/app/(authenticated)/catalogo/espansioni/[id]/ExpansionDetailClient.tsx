"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { CalendarDays, CheckCircle2, Hash, Languages, Layers, SearchX, SlidersHorizontal } from "lucide-react";
import type { ExpansionDetail, FeaturedCard } from "@/lib/catalog";
import {
  CATALOG_HTML_LANG,
  CATALOG_LANGUAGE_INFO,
  displayName,
  fetchExpansionDetail,
  parseCatalogLanguage,
} from "@/lib/catalog";
import {
  cardNumber,
  compareCardNumbers,
  hasRarity,
  rarityRank,
} from "@/lib/card-display";
import { useGridDensity } from "@/hooks/usePersistentChoice";
import { useSlashFocus } from "@/hooks/useSlashFocus";
import { useLoadOwnedCards, useOwnedCards } from "@/lib/owned-cards";
import { Card } from "@/components/Card";
import { CardDetailModal } from "@/components/CardDetailModal";
import { CardGrid, CardGridSkeleton } from "@/components/cards/CardGrid";
import { DensityToggle } from "@/components/cards/DensityToggle";
import { OwnedToggle } from "@/components/cards/OwnedToggle";
import { formatReleaseDate } from "@/components/ExpansionTile";
import { PageContainer } from "@/components/PageContainer";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, SheetHandle } from "@/components/ui/Dialog";
import { ActiveFilterChip, FilterChip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { SearchField } from "@/components/ui/SearchField";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Skeleton } from "@/components/ui/Skeleton";

type Sort = "number" | "name" | "rarity" | "hp";
type OwnedFilter = "all" | "owned" | "missing";

type Facet = { value: string; count: number };

function facetsOf(cards: FeaturedCard[], pick: (card: FeaturedCard) => string[]): Facet[] {
  const counts = new Map<string, number>();
  for (const card of cards) {
    for (const value of pick(card)) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()].map(([value, count]) => ({ value, count }));
}

function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export default function ExpansionDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const highlightCardId = searchParams.get("card");
  const lang = parseCatalogLanguage(searchParams.get("lang"));
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useSlashFocus(searchRef);

  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "error" }
    | { status: "ready"; expansion: ExpansionDetail }
  >({ status: "loading" });
  const [selectedCard, setSelectedCard] = useState<FeaturedCard | null>(null);

  // Filtri e ordinamento lavorano solo sulle carte già caricate.
  const [query, setQuery] = useState("");
  // Il campo risponde subito a ogni tasto; il filtro della griglia segue a
  // priorità bassa e non blocca la digitazione.
  const deferredQuery = useDeferredValue(query);
  const [rarities, setRarities] = useState<string[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [sort, setSort] = useState<Sort>("number");
  const [density, setDensity] = useGridDensity();
  // "Ce l'ho": carte nel binder personale "Le mie carte".
  useLoadOwnedCards();
  const owned = useOwnedCards();
  const ownedReady = owned.status === "ready";
  const [ownedFilter, setOwnedFilter] = useState<OwnedFilter>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    fetchExpansionDetail(params.id, lang)
      .then((expansion) => {
        if (!cancelled) setState({ status: "ready", expansion });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [params.id, lang]);

  useEffect(() => {
    if (state.status !== "ready" || !highlightCardId) return;
    const frame = requestAnimationFrame(() => {
      highlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [state, highlightCardId]);

  const cards = useMemo(
    () => (state.status === "ready" ? state.expansion.cards : []),
    [state],
  );

  const rarityFacets = useMemo(
    () =>
      facetsOf(cards, (card) => (hasRarity(card.rarity) ? [card.rarity] : [])).sort(
        (a, b) => rarityRank(a.value) - rarityRank(b.value) || a.value.localeCompare(b.value),
      ),
    [cards],
  );
  const typeFacets = useMemo(
    () => facetsOf(cards, (card) => card.types).sort((a, b) => b.count - a.count),
    [cards],
  );

  const visibleCards = useMemo(() => {
    const needle = deferredQuery.trim().toLowerCase().replace(/^#/, "");
    const filtered = cards.filter((card) => {
      if (rarities.length > 0 && !rarities.includes(card.rarity)) return false;
      if (types.length > 0 && !card.types.some((type) => types.includes(type))) return false;
      if (ownedReady && ownedFilter !== "all" && owned.ids.has(card.id) !== (ownedFilter === "owned")) {
        return false;
      }
      if (!needle) return true;
      const number = cardNumber(card)?.toLowerCase() ?? "";
      return (
        card.name.toLowerCase().includes(needle) ||
        card.nameEn?.toLowerCase().includes(needle) ||
        number === needle ||
        number.replace(/^0+/, "") === needle.replace(/^0+/, "")
      );
    });
    const byNumber = (a: FeaturedCard, b: FeaturedCard) =>
      compareCardNumbers(cardNumber(a), cardNumber(b));
    switch (sort) {
      case "name":
        return [...filtered].sort(
          (a, b) => displayName(a).localeCompare(displayName(b), "it") || byNumber(a, b),
        );
      case "rarity":
        return [...filtered].sort(
          (a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || byNumber(a, b),
        );
      case "hp":
        return [...filtered].sort((a, b) => (b.hp ?? -1) - (a.hp ?? -1) || byNumber(a, b));
      default:
        // Ordine del set così come arriva dal catalogo.
        return filtered;
    }
  }, [cards, deferredQuery, rarities, types, sort, ownedReady, ownedFilter, owned.ids]);

  const ownedCount = useMemo(
    () => cards.filter((card) => owned.ids.has(card.id)).length,
    [cards, owned.ids],
  );

  // Filtri del pannello (la ricerca resta nella barra).
  const panelFilters =
    rarities.length + types.length + (ownedReady && ownedFilter !== "all" ? 1 : 0);
  const activeFilters =
    rarities.length +
    types.length +
    (query.trim() ? 1 : 0) +
    (ownedReady && ownedFilter !== "all" ? 1 : 0);

  function clearFilters() {
    setQuery("");
    setRarities([]);
    setTypes([]);
    setOwnedFilter("all");
  }

  const expansion = state.status === "ready" ? state.expansion : null;

  return (
    <PageContainer className="gap-6">
      {/* Su smartphone c'è il pulsante indietro nella barra in cima. */}
      <div className="hidden md:block">
        <Breadcrumbs
          items={[
            { label: "Catalogo", href: "/catalogo" },
            ...(expansion
              ? [{ label: expansion.serie.name }, { label: displayName(expansion) }]
              : [{ label: "Espansione" }]),
          ]}
        />
      </div>

      {state.status === "loading" && (
        <div className="flex items-center gap-4 sm:gap-6">
          <Skeleton className="h-20 w-32 shrink-0 sm:h-24 sm:w-56" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-40" />
          </div>
        </div>
      )}

      {expansion && (
        <header className="flex items-center gap-4 sm:gap-6">
          <div className="flex h-20 w-32 shrink-0 items-center justify-center self-start rounded-[var(--radius-xl)] border border-border bg-sunken p-3 sm:h-24 sm:w-56 sm:self-center sm:p-4">
            {expansion.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={expansion.logo}
                alt={displayName(expansion)}
                // Le espansioni cinesi mostrano il logo dell'edizione giapponese.
                title={
                  (lang === "zh-tw" || lang === "zh-cn") && expansion.logo.includes("_ja-logo")
                    ? "Logo dell'edizione giapponese"
                    : undefined
                }
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <Layers className="h-8 w-8 text-foreground-muted" aria-hidden />
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:gap-2.5">
            <p className="eyebrow">{expansion.serie.name}</p>
            {lang !== "en" && (
              <p className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-foreground-secondary">
                <Languages className="h-3 w-3" aria-hidden />
                Edizione {CATALOG_LANGUAGE_INFO[lang].adjective}
              </p>
            )}
            {(lang === "zh-tw" || lang === "zh-cn") && expansion.logo?.includes("_ja-logo") && (
              <p className="text-[11px] text-foreground-muted">Logo dell&apos;edizione giapponese.</p>
            )}
            <div className="flex flex-col gap-0.5">
              <h1 className="font-display text-xl font-semibold tracking-[-0.02em] text-foreground sm:text-[1.75rem]">
                {displayName(expansion)}
              </h1>
              {expansion.nameEn && (
                <p lang={CATALOG_HTML_LANG[lang]} className="text-sm text-foreground-muted">
                  {expansion.name}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-foreground-muted">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                {formatReleaseDate(expansion.releaseDate, "long")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Hash className="h-3.5 w-3.5" aria-hidden />
                <span className="font-mono tabular-nums text-foreground-secondary">
                  {expansion.cardCount.total}
                </span>
                carte
                {expansion.cardCount.official !== expansion.cardCount.total && (
                  <span className="hidden sm:inline">
                    (<span className="font-mono tabular-nums">{expansion.cardCount.official}</span>{" "}
                    ufficiali + segrete)
                  </span>
                )}
              </span>
              {ownedReady && (
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden />
                  Ce l&apos;hai:{" "}
                  <span className="font-mono tabular-nums text-foreground-secondary">
                    {ownedCount}
                  </span>{" "}
                  di {cards.length}
                </span>
              )}
            </div>
            {ownedReady && cards.length > 0 && (
              <ProgressBar
                value={(ownedCount / cards.length) * 100}
                label={`Carte possedute di ${displayName(expansion)}`}
                tone={ownedCount >= cards.length ? "success" : "accent"}
                className="max-w-xs"
              />
            )}
          </div>
        </header>
      )}

      {state.status === "loading" && <CardGridSkeleton count={18} density={density} />}

      {state.status === "error" && (
        <EmptyState
          tone="error"
          title="Espansione non trovata"
          description="Il set potrebbe non esistere più o il catalogo non è raggiungibile."
          action={
            <Button href="/catalogo" variant="secondary">
              Torna al catalogo
            </Button>
          }
        />
      )}

      {expansion && cards.length === 0 && <EmptyState title="Nessuna carta in questa espansione" />}

      {expansion && cards.length > 0 && (
        <section className="flex flex-col gap-5" aria-label="Carte dell'espansione">
          {/* Sopra i bottoni delle carte (z-10), sotto la barra dell'app (z-20). */}
          <div
            className="sticky z-[15] -mx-4 flex flex-col gap-3 border-b border-border/80 bg-background/85 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 xl:-mx-10 xl:px-10"
            style={{ top: "calc(var(--topbar-h) + env(safe-area-inset-top))" }}
          >
            <div className="flex items-center gap-2">
              <SearchField
                ref={searchRef}
                label="Cerca in questa espansione"
                placeholder="Nome o numero…"
                value={query}
                onValueChange={setQuery}
                shortcut="/"
                className="min-w-0 flex-1 sm:max-w-sm"
              />
              {/* Filtri e ordinamento in un pannello: la barra resta di una riga. */}
              <Button
                variant={panelFilters > 0 ? "primary" : "secondary"}
                onClick={() => setFiltersOpen(true)}
                aria-haspopup="dialog"
                aria-label={panelFilters > 0 ? `Filtri, ${panelFilters} attivi` : "Filtri e ordinamento"}
                className="shrink-0"
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">Filtri</span>
                {panelFilters > 0 && (
                  <span className="font-mono text-xs tabular-nums">{panelFilters}</span>
                )}
              </Button>
              <div className="ml-auto hidden items-center gap-2 sm:flex">
                <SortSelect value={sort} onChange={setSort} />
                <DensityToggle value={density} onChange={setDensity} />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2" aria-live="polite">
            <p className="text-[13px] text-foreground-muted">
              <span className="font-mono tabular-nums text-foreground-secondary">
                {visibleCards.length}
              </span>
              {activeFilters > 0 ? ` di ${cards.length} carte` : " carte"}
            </p>
            {ownedReady && ownedFilter !== "all" && (
              <ActiveFilterChip onRemove={() => setOwnedFilter("all")} label="Mostra tutte le carte">
                {ownedFilter === "owned" ? "Ce l'ho" : "Mancanti"}
              </ActiveFilterChip>
            )}
            {query.trim() && (
              <ActiveFilterChip onRemove={() => setQuery("")} label="Rimuovi la ricerca">
                «{query.trim()}»
              </ActiveFilterChip>
            )}
            {rarities.map((value) => (
              <ActiveFilterChip
                key={`r-${value}`}
                onRemove={() => setRarities((list) => toggle(list, value))}
                label={`Rimuovi filtro rarità ${value}`}
              >
                {value}
              </ActiveFilterChip>
            ))}
            {types.map((value) => (
              <ActiveFilterChip
                key={`t-${value}`}
                onRemove={() => setTypes((list) => toggle(list, value))}
                label={`Rimuovi filtro tipo ${value}`}
              >
                {value}
              </ActiveFilterChip>
            ))}
            {activeFilters > 1 && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-medium text-foreground-muted underline-offset-2 hover:text-foreground hover:underline"
              >
                Azzera tutto
              </button>
            )}
          </div>

          {visibleCards.length === 0 ? (
            <EmptyState
              icon={<SearchX className="h-5 w-5" strokeWidth={1.75} aria-hidden />}
              title="Nessuna carta corrisponde ai filtri"
              description="Prova a rimuovere qualche filtro o a cercare un altro nome."
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Azzera filtri
                </Button>
              }
            />
          ) : (
            <CardGrid density={density}>
              {visibleCards.map((card, index) => {
                const highlighted = highlightCardId === card.id;
                return (
                  <div
                    key={card.id}
                    id={`card-${card.id}`}
                    ref={highlighted ? highlightRef : undefined}
                    className="min-w-0"
                  >
                    <Card
                      framed
                      card={card}
                      showSet={false}
                      highlighted={highlighted}
                      priority={index < 8}
                      onClick={() => setSelectedCard(card)}
                      actions={<OwnedToggle cardId={card.id} name={displayName(card)} />}
                    />
                  </div>
                );
              })}
            </CardGrid>
          )}
        </section>
      )}

      {filtersOpen && (
        <Dialog onClose={() => setFiltersOpen(false)} labelledBy="expansion-filters" size="md" swipeToClose>
          <SheetHandle />
          <div className="flex items-center justify-between gap-3 px-5 pt-3 sm:px-6 sm:pt-5">
            <h2 id="expansion-filters" className="font-display text-lg font-semibold text-foreground">
              Filtri
            </h2>
            <DialogClose onClose={() => setFiltersOpen(false)} />
          </div>
          <div className="flex flex-col gap-5 px-5 py-4 sm:px-6">
            {ownedReady && (
              <FilterSection title="Mostra">
                <SegmentedControl<OwnedFilter>
                  label="Mostra carte"
                  value={ownedFilter}
                  onChange={setOwnedFilter}
                  options={[
                    { value: "all", label: "Tutte" },
                    { value: "owned", label: "Ce l'ho", count: ownedCount },
                    { value: "missing", label: "Mancanti", count: cards.length - ownedCount },
                  ]}
                />
              </FilterSection>
            )}
            {rarityFacets.length > 1 && (
              <FilterSection title="Rarità" count={rarities.length}>
                <div role="group" aria-label="Filtra per rarità" className="flex flex-wrap gap-2">
                  {rarityFacets.map((facet) => (
                    <FilterChip
                      key={facet.value}
                      selected={rarities.includes(facet.value)}
                      onToggle={() => setRarities((list) => toggle(list, facet.value))}
                      count={facet.count}
                    >
                      {facet.value}
                    </FilterChip>
                  ))}
                </div>
              </FilterSection>
            )}
            {typeFacets.length > 1 && (
              <FilterSection title="Tipo" count={types.length}>
                <div role="group" aria-label="Filtra per tipo" className="flex flex-wrap gap-2">
                  {typeFacets.map((facet) => (
                    <FilterChip
                      key={facet.value}
                      selected={types.includes(facet.value)}
                      onToggle={() => setTypes((list) => toggle(list, facet.value))}
                      count={facet.count}
                    >
                      {facet.value}
                    </FilterChip>
                  ))}
                </div>
              </FilterSection>
            )}
            {/* Su smartphone ordinamento e vista sono qui; da sm anche nella barra. */}
            <div className="flex flex-wrap items-end gap-3 sm:hidden">
              <div className="min-w-0 flex-1">
                <SortSelect value={sort} onChange={setSort} visibleLabel />
              </div>
              <DensityToggle value={density} onChange={setDensity} />
            </div>
          </div>
          <div className="sticky bottom-0 flex items-center gap-2 border-t border-border bg-surface px-5 py-3 sm:px-6">
            <Button
              variant="ghost"
              disabled={panelFilters === 0}
              onClick={() => {
                setRarities([]);
                setTypes([]);
                setOwnedFilter("all");
              }}
            >
              Azzera
            </Button>
            <Button variant="ember" className="flex-1" onClick={() => setFiltersOpen(false)}>
              {visibleCards.length === 1 ? "Mostra 1 carta" : `Mostra ${visibleCards.length} carte`}
            </Button>
          </div>
        </Dialog>
      )}

      {selectedCard && (
        <CardDetailModal card={selectedCard} onClose={() => setSelectedCard(null)} />
      )}
    </PageContainer>
  );
}

function FilterSection({
  title,
  count = 0,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        {title}
        {count > 0 && (
          <span className="rounded-full bg-accent-soft px-1.5 font-mono text-[11px] tabular-nums text-accent-text">
            {count}
          </span>
        )}
      </h3>
      {children}
    </section>
  );
}

function SortSelect({
  value,
  onChange,
  visibleLabel = false,
}: {
  value: Sort;
  onChange: (value: Sort) => void;
  visibleLabel?: boolean;
}) {
  return (
    <Select
      label="Ordina per"
      srLabel={!visibleLabel}
      compact={!visibleLabel}
      value={value}
      onChange={(event) => onChange(event.target.value as Sort)}
    >
      <option value="number">Ordine del set</option>
      <option value="name">Nome A–Z</option>
      <option value="rarity">Rarità (alta → bassa)</option>
      <option value="hp">PS (alti → bassi)</option>
    </Select>
  );
}
