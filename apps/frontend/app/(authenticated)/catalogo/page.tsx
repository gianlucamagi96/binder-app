"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Languages, Layers, SearchX, Sparkles } from "lucide-react";
import type {
  CardSearchResult,
  CardSearchSort,
  CatalogLanguage,
  Expansion,
  FeaturedCard,
  SetFacet,
} from "@/lib/catalog";
import {
  CATALOG_LANGUAGES,
  CATALOG_LANGUAGE_INFO,
  CATALOG_LANGUAGE_OPTIONS,
  displayName,
  expansionHref,
  fetchExpansions,
  qualifyExpansionId,
  searchCatalogCards,
  searchResultToFeaturedCard,
} from "@/lib/catalog";
import { API_URL } from "@/lib/auth";
import { useCatalogLanguage, useGridDensity } from "@/hooks/usePersistentChoice";
import { useLoadOwnedCards, useOwnedCards } from "@/lib/owned-cards";
import { useSlashFocus } from "@/hooks/useSlashFocus";
import { Card } from "@/components/Card";
import { CardDetailModal } from "@/components/CardDetailModal";
import { CardGrid, CardGridSkeleton } from "@/components/cards/CardGrid";
import { DensityToggle } from "@/components/cards/DensityToggle";
import { OwnedToggle } from "@/components/cards/OwnedToggle";
import { ExpansionTile, ExpansionTileSkeleton } from "@/components/ExpansionTile";
import { PageContainer, PageHeader } from "@/components/PageContainer";
import { MobileTopBar } from "@/components/shell/MobileTopBar";
import { Button } from "@/components/ui/Button";
import { ActiveFilterChip, FilterChip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { SearchField } from "@/components/ui/SearchField";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { UnderlineTabs } from "@/components/ui/UnderlineTabs";

const CARD_PAGE_SIZE = 24;
const MAX_SET_CHIPS = 10;

type CardState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "ready";
      results: CardSearchResult[];
      page: number;
      hasMore: boolean;
      total: number | null;
      approximate: boolean;
    };

type FeaturedState =
  { status: "loading" } | { status: "error" } | { status: "ready"; cards: FeaturedCard[] };

type Scope = "all" | "cards" | "expansions";

// Nomi delle lingue per le schede su smartphone ("Inglese", non "EN").
const LANGUAGE_TABS = CATALOG_LANGUAGE_OPTIONS.map((option) => ({
  value: option.value,
  label: CATALOG_LANGUAGE_INFO[option.value].tabLabel,
}));

/** Carte possedute per espansione, dall'id carta "<espansione>-<numero>". */
function countBySet(cardIds: ReadonlySet<string>) {
  const counts = new Map<string, number>();
  for (const id of cardIds) {
    const dash = id.lastIndexOf("-");
    if (dash > 0) {
      const setId = id.slice(0, dash);
      counts.set(setId, (counts.get(setId) ?? 0) + 1);
    }
  }
  return counts;
}

/** Raggruppa espansioni consecutive della stessa serie, mantenendo l'ordine del backend. */
function groupBySerie(expansions: Expansion[]) {
  const groups: { serie: string; items: Expansion[] }[] = [];
  for (const expansion of expansions) {
    const last = groups[groups.length - 1];
    if (last && last.serie === expansion.serie.name) last.items.push(expansion);
    else groups.push({ serie: expansion.serie.name, items: [expansion] });
  }
  return groups;
}

/**
 * Ricerca arrivata dall'indirizzo (/catalogo?q=…&lang=…), per esempio da un
 * tag nel dettaglio di una carta: la applica e ripulisce l'indirizzo, così lo
 * stesso tag cliccato di nuovo riparte.
 */
function UrlSearch({ onApply }: { onApply: (q: string, lang: CatalogLanguage | null) => void }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = params.get("q")?.trim() ?? "";
  const lang = params.get("lang");
  const apply = useRef(onApply);
  useEffect(() => {
    apply.current = onApply;
  });
  useEffect(() => {
    if (!q) return;
    const language = (CATALOG_LANGUAGES as readonly string[]).includes(lang ?? "")
      ? (lang as CatalogLanguage)
      : null;
    apply.current(q, language);
    router.replace(pathname, { scroll: false });
  }, [q, lang, router, pathname]);
  return null;
}

export default function CatalogoPage() {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedCard, setSelectedCard] = useState<FeaturedCard | null>(null);

  const [cardState, setCardState] = useState<CardState>({ status: "idle" });
  const [featuredState, setFeaturedState] = useState<FeaturedState>({
    status: "loading",
  });

  const [expansions, setExpansions] = useState<Expansion[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalExpansions, setTotalExpansions] = useState(0);
  const [expansionsStatus, setExpansionsStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingMoreCards, setLoadingMoreCards] = useState(false);

  // Solo presentazione: filtrano e ordinano i risultati già caricati.
  const [scope, setScope] = useState<Scope>("all");
  const [sort, setSort] = useState<CardSearchSort>("relevance");
  const [setFilter, setSetFilter] = useState<string[]>([]);
  // Espansioni di tutti i risultati della ricerca, calcolate dal backend.
  const [setFacets, setSetFacets] = useState<SetFacet[]>([]);
  const [density, setDensity] = useGridDensity();
  const [lang, setLang] = useCatalogLanguage();
  useLoadOwnedCards();
  const owned = useOwnedCards();
  const ownedBySet = useMemo(
    () => (owned.status === "ready" ? countBySet(owned.ids) : null),
    [owned.status, owned.ids],
  );
  // Italiano, giapponese e cinese: niente carte in evidenza (sono del catalogo
  // inglese), ricerca per nome nella lingua del catalogo o in inglese.
  const isLocalized = lang !== "en";
  const langInfo = CATALOG_LANGUAGE_INFO[lang];

  const searchRef = useRef<HTMLInputElement>(null);
  useSlashFocus(searchRef);

  const isSearching = debouncedQuery.length > 0;
  const canSearchCards = debouncedQuery.length >= 2;
  const isDebouncing = query.trim() !== debouncedQuery;

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timeout);
  }, [query]);

  // Solo l'ultima richiesta aggiorna l'elenco: cambiando lingua o ricerca in
  // fretta, una risposta vecchia non deve sovrascrivere quella nuova.
  const expansionsRequest = useRef(0);
  const loadExpansions = useCallback(
    async (cursor: string | null, q: string, append: boolean, language: CatalogLanguage) => {
      const request = ++expansionsRequest.current;
      if (append) {
        setLoadingMore(true);
      } else {
        setExpansionsStatus("loading");
      }
      try {
        const page = await fetchExpansions({
          limit: 24,
          cursor,
          q: q.length >= 1 ? q : undefined,
          lang: language,
        });
        if (request !== expansionsRequest.current) return;
        setExpansions((prev) => (append ? [...prev, ...page.items] : page.items));
        setNextCursor(page.nextCursor);
        setTotalExpansions(page.total);
        setExpansionsStatus("ready");
      } catch {
        if (request !== expansionsRequest.current) return;
        if (!append) {
          setExpansions([]);
          setNextCursor(null);
          setExpansionsStatus("error");
        }
      } finally {
        if (request === expansionsRequest.current) setLoadingMore(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadExpansions(null, debouncedQuery, false, lang);
  }, [debouncedQuery, lang, loadExpansions]);

  // Le carte in evidenza vengono dal catalogo inglese.
  useEffect(() => {
    if (isSearching || isLocalized) return;
    let cancelled = false;
    setFeaturedState({ status: "loading" });
    fetch(`${API_URL}/catalog/cards/featured?limit=12`)
      .then((res) => {
        if (!res.ok) throw new Error("featured failed");
        return res.json();
      })
      .then((cards: FeaturedCard[]) => {
        if (!cancelled) setFeaturedState({ status: "ready", cards });
      })
      .catch(() => {
        if (!cancelled) setFeaturedState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [isSearching, isLocalized]);

  useEffect(() => {
    if (!canSearchCards) {
      setCardState({ status: "idle" });
      setLoadingMoreCards(false);
      return;
    }
    let cancelled = false;
    setCardState({ status: "loading" });
    setLoadingMoreCards(false);
    searchCatalogCards(debouncedQuery, {
      limit: CARD_PAGE_SIZE,
      page: 1,
      lang,
      sort,
      setIds: setFilter,
    })
      .then((page) => {
        if (!cancelled) {
          setCardState({
            status: "ready",
            results: page.items,
            page: page.page,
            hasMore: page.hasMore,
            total: page.total ?? null,
            approximate: page.approximate ?? false,
          });
          if (page.facets) setSetFacets(page.facets.sets);
        }
      })
      .catch(() => {
        if (!cancelled) setCardState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [canSearchCards, debouncedQuery, lang, sort, setFilter]);

  async function loadMoreCards() {
    if (cardState.status !== "ready" || !cardState.hasMore || loadingMoreCards) {
      return;
    }
    setLoadingMoreCards(true);
    try {
      const nextPage = cardState.page + 1;
      const page = await searchCatalogCards(debouncedQuery, {
        limit: CARD_PAGE_SIZE,
        page: nextPage,
        lang,
        sort,
        setIds: setFilter,
      });
      setCardState((prev) => {
        if (prev.status !== "ready") return prev;
        return {
          ...prev,
          results: [...prev.results, ...page.items],
          page: page.page,
          hasMore: page.hasMore,
        };
      });
    } catch {
      // Keep existing results; user can retry via the button.
    } finally {
      setLoadingMoreCards(false);
    }
  }

  function handleQueryChange(value: string) {
    setQuery(value);
    // I filtri valgono per una ricerca: con un'altra ricerca ripartono da zero.
    setSetFilter([]);
    setSetFacets([]);
  }

  function applyUrlSearch(value: string, language: CatalogLanguage | null) {
    if (language && language !== lang) handleLanguageChange(language);
    handleQueryChange(value);
    setDebouncedQuery(value);
    window.scrollTo({ top: 0 });
  }

  function handleLanguageChange(value: CatalogLanguage) {
    setLang(value);
    setSetFilter([]);
    setSetFacets([]);
    setSort("relevance");
  }

  const searchResults = cardState.status === "ready" ? cardState.results : null;

  const visibleResults = useMemo(
    () => (searchResults ?? []).map(searchResultToFeaturedCard),
    [searchResults],
  );
  const resultTotal =
    cardState.status === "ready" ? (cardState.total ?? cardState.results.length) : null;

  const expansionGroups = useMemo(() => groupBySerie(expansions), [expansions]);

  function toggleSet(id: string) {
    setSetFilter((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  const showCards = scope !== "expansions";
  const showExpansions = scope !== "cards";
  const cardsLoading =
    (canSearchCards && cardState.status === "loading") || (canSearchCards && isDebouncing);

  return (
    <PageContainer className="gap-6 pt-0 sm:pt-0 md:gap-8 md:pt-8">
      <Suspense>
        <UrlSearch onApply={applyUrlSearch} />
      </Suspense>
      {/* Su smartphone: ricerca in cima con scansione e wishlist, poi le lingue in schede. */}
      <MobileTopBar
        className="-mx-4 sm:-mx-6"
        search={
          <SearchField
            size="lg"
            shape="pill"
            label="Cerca nel catalogo"
            placeholder={
              isLocalized ? `${langInfo.nativeExample}, Pikachu…` : "Cerca carte e set"
            }
            value={query}
            onValueChange={handleQueryChange}
            loading={cardsLoading || (isSearching && expansionsStatus === "loading")}
            enterKeyHint="search"
            className="min-w-0 flex-1"
          />
        }
      />
      <UnderlineTabs<CatalogLanguage>
        label="Lingua del catalogo"
        value={lang}
        onChange={handleLanguageChange}
        options={LANGUAGE_TABS}
        className="-mx-4 -mt-6 sm:-mx-6 md:hidden"
      />

      <div className="hidden md:block">
        <PageHeader
          eyebrow={lang === "zh-cn" ? "PTCG-card-data" : "TCGdex"}
          title="Catalogo"
          description={
            isLocalized
              ? `Carte ed espansioni ${langInfo.adjectivePlural}: aggiungile a binder e wishlist come quelle inglesi.`
              : "Cerca qualsiasi carta o espansione: i risultati si aggiornano mentre digiti."
          }
        />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {/* Su smartphone il campo è nella barra in cima. */}
          <div className="hidden w-full md:block md:max-w-2xl">
            <SearchField
              ref={searchRef}
              size="lg"
              label="Cerca nel catalogo"
              placeholder={
                isLocalized
                  ? `Cerca per nome: ${langInfo.nativeExample}, Pikachu…`
                  : "Nome, espansione o numero: Charizard 151, Pikachu 025/165…"
              }
              value={query}
              onValueChange={handleQueryChange}
              loading={cardsLoading || (isSearching && expansionsStatus === "loading")}
              shortcut="/"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden md:block">
              <SegmentedControl<CatalogLanguage>
                label="Lingua del catalogo"
                value={lang}
                onChange={handleLanguageChange}
                options={CATALOG_LANGUAGE_OPTIONS}
              />
            </div>
            <SegmentedControl<Scope>
              label="Mostra"
              value={scope}
              onChange={setScope}
              options={[
                { value: "all", label: "Tutto" },
                {
                  value: "cards",
                  label: "Carte",
                  count: resultTotal ?? undefined,
                },
                {
                  value: "expansions",
                  label: "Espansioni",
                  count: expansionsStatus === "ready" ? totalExpansions : undefined,
                },
              ]}
            />
          </div>
        </div>
        <p className="min-h-4 text-xs text-foreground-muted max-md:empty:hidden" aria-live="polite">
          {query.trim().length === 1
            ? "Un altro carattere per cercare anche le carte."
            : isSearching && !isDebouncing
              ? `Risultati per «${debouncedQuery}»`
              : ""}
        </p>
      </div>

      {showCards && (
        <section className="flex flex-col gap-4" aria-labelledby="catalog-cards">
          <SectionHeader
            id="catalog-cards"
            icon={canSearchCards ? <Layers /> : isLocalized ? <Languages /> : <Sparkles />}
            title={
              canSearchCards
                ? "Carte"
                : isLocalized
                  ? `Carte ${langInfo.adjectivePlural}`
                  : "Carte in evidenza"
            }
            count={
              canSearchCards && cardState.status === "ready"
                ? `${cardState.total ?? `${cardState.results.length}${cardState.hasMore ? "+" : ""}`}`
                : undefined
            }
            action={
              <>
                {canSearchCards && (
                  <Select
                    label="Ordina per"
                    srLabel
                    compact
                    value={sort}
                    onChange={(event) => setSort(event.target.value as CardSearchSort)}
                  >
                    <option value="relevance">Più pertinenti</option>
                    <option value="newest">Più recenti</option>
                    <option value="oldest">Meno recenti</option>
                  </Select>
                )}
                <DensityToggle value={density} onChange={setDensity} />
              </>
            }
          />

          {canSearchCards && (setFacets.length > 1 || setFilter.length > 0) && (
            <div className="flex flex-col gap-2">
              <div
                className="scroll-fade-x -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
                role="group"
                aria-label="Filtra per espansione"
              >
                {setFacets.slice(0, MAX_SET_CHIPS).map((facet) => (
                  <FilterChip
                    key={facet.id}
                    selected={setFilter.includes(facet.id)}
                    onToggle={() => toggleSet(facet.id)}
                    count={facet.count}
                  >
                    {displayName(facet)}
                  </FilterChip>
                ))}
              </div>
              {setFilter.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-foreground-muted">Filtri attivi:</span>
                  {setFilter.map((id) => {
                    const facet = setFacets.find((item) => item.id === id);
                    const name = facet ? displayName(facet) : id;
                    return (
                      <ActiveFilterChip
                        key={id}
                        onRemove={() => toggleSet(id)}
                        label={`Rimuovi filtro espansione ${name}`}
                      >
                        {name}
                      </ActiveFilterChip>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setSetFilter([])}
                    className="text-xs font-medium text-foreground-muted underline-offset-2 hover:text-foreground hover:underline"
                  >
                    Azzera
                  </button>
                </div>
              )}
            </div>
          )}

          {!isSearching && isLocalized && (
            <EmptyState
              compact
              icon={<Languages className="h-5 w-5" strokeWidth={1.75} aria-hidden />}
              title={`Cerca una carta ${langInfo.adjective}`}
              description={`Scrivi il nome in ${langInfo.languageName} (${langInfo.nativeExample}) oppure quello inglese (${langInfo.englishExample}), anche con l'espansione o il numero.`}
            />
          )}

          {!isSearching && !isLocalized && featuredState.status === "loading" && (
            <CardGridSkeleton count={12} density={density} />
          )}

          {!isSearching &&
            !isLocalized &&
            featuredState.status === "ready" &&
            featuredState.cards.length > 0 && (
              <CardGrid density={density}>
                {featuredState.cards.map((card, index) => (
                  <Card
                    framed
                    key={card.id}
                    card={card}
                    priority={index < 6}
                    onClick={() => setSelectedCard(card)}
                    actions={<OwnedToggle cardId={card.id} name={card.name} />}
                  />
                ))}
              </CardGrid>
            )}

          {!isSearching && !isLocalized && featuredState.status === "error" && (
            <EmptyState
              compact
              tone="error"
              title="Carte in evidenza non disponibili"
              description="Puoi comunque cercare una carta per nome."
            />
          )}

          {isSearching && !canSearchCards && (
            <EmptyState
              compact
              title="Continua a digitare"
              description="Servono almeno 2 caratteri per cercare tra le carte."
            />
          )}

          {canSearchCards && cardState.status === "loading" && (
            <CardGridSkeleton count={12} density={density} />
          )}

          {canSearchCards && cardState.status === "error" && (
            <EmptyState
              tone="error"
              title="Ricerca carte non riuscita"
              description="Il catalogo potrebbe essere temporaneamente non disponibile. Riprova tra poco."
            />
          )}

          {canSearchCards && cardState.status === "ready" && cardState.results.length === 0 && (
            <EmptyState
              icon={<SearchX className="h-5 w-5" strokeWidth={1.75} aria-hidden />}
              title="Nessuna carta trovata"
              description={
                isLocalized
                  ? `Nessun risultato per «${debouncedQuery}». Prova con il nome ${langInfo.languageName} o con quello inglese.`
                  : `Nessun risultato per «${debouncedQuery}». Controlla l'ortografia o prova con il nome inglese.`
              }
            />
          )}

          {canSearchCards && cardState.status === "ready" && cardState.results.length > 0 && (
            <div className="flex flex-col gap-6">
              {cardState.approximate && (
                <p
                  role="status"
                  className="rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-sm text-foreground-secondary"
                >
                  Nessuna carta si chiama esattamente «{debouncedQuery}»: ecco quelle con un nome
                  simile.
                </p>
              )}
              <CardGrid density={density}>
                {visibleResults.map((card, index) => (
                  <Card
                    framed
                    key={card.id}
                    card={card}
                    priority={index < 6}
                    onClick={() => setSelectedCard(card)}
                    actions={<OwnedToggle cardId={card.id} name={card.name} />}
                  />
                ))}
              </CardGrid>
              {cardState.hasMore && (
                <div className="flex flex-col items-center gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => void loadMoreCards()}
                    disabled={loadingMoreCards}
                  >
                    {loadingMoreCards ? "Caricamento…" : "Mostra altre carte"}
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {showExpansions && (
        <section className="flex flex-col gap-5" aria-labelledby="catalog-expansions">
          <SectionHeader
            id="catalog-expansions"
            icon={<Layers />}
            title="Espansioni"
            count={
              expansionsStatus === "ready"
                ? `${totalExpansions}${debouncedQuery ? ` per «${debouncedQuery}»` : ""}`
                : undefined
            }
          />

          {expansionsStatus === "loading" && (
            <div className="grid-tiles" role="status" aria-label="Caricamento espansioni">
              {Array.from({ length: 12 }).map((_, i) => (
                <ExpansionTileSkeleton key={i} />
              ))}
            </div>
          )}

          {expansionsStatus === "error" && (
            <EmptyState
              tone="error"
              title="Impossibile caricare le espansioni"
              action={
                <Button
                  variant="secondary"
                  onClick={() => void loadExpansions(null, debouncedQuery, false, lang)}
                >
                  Riprova
                </Button>
              }
            />
          )}

          {expansionsStatus === "ready" && expansions.length === 0 && (
            <EmptyState
              compact
              title="Nessuna espansione trovata"
              description={
                debouncedQuery
                  ? `Nessun set corrisponde a «${debouncedQuery}».`
                  : "Il catalogo sembra vuoto al momento."
              }
            />
          )}

          {expansionsStatus === "ready" && expansions.length > 0 && (
            <div className="flex flex-col gap-8">
              {expansionGroups.map((group, index) => (
                <div key={`${group.serie}-${index}`} className="flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <h3 className="eyebrow shrink-0">{group.serie}</h3>
                    <div className="h-px flex-1 bg-border" aria-hidden />
                    <span className="font-mono text-[11px] tabular-nums text-foreground-muted">
                      {group.items.length}
                    </span>
                  </div>
                  <div className="grid-tiles">
                    {group.items.map((expansion) => (
                      <ExpansionTile
                        key={expansion.id}
                        expansion={expansion}
                        href={expansionHref(expansion.id, lang)}
                        lang={lang}
                        owned={
                          ownedBySet?.get(qualifyExpansionId(expansion.id, lang)) ??
                          (ownedBySet ? 0 : undefined)
                        }
                      />
                    ))}
                  </div>
                </div>
              ))}
              {nextCursor && (
                <div className="flex flex-col items-center gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => void loadExpansions(nextCursor, debouncedQuery, true, lang)}
                    disabled={loadingMore}
                  >
                    {loadingMore ? "Caricamento…" : "Carica altre espansioni"}
                  </Button>
                  <p className="font-mono text-[11px] tabular-nums text-foreground-muted">
                    {expansions.length} di {totalExpansions}
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {selectedCard && (
        <CardDetailModal card={selectedCard} onClose={() => setSelectedCard(null)} />
      )}
    </PageContainer>
  );
}
