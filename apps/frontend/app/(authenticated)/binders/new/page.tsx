"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { API_URL, type TcgGame } from "@/lib/auth";
import type { CatalogLanguage, Expansion } from "@/lib/catalog";
import {
  CATALOG_LANGUAGE_INFO,
  CATALOG_LANGUAGES,
  displayName,
  fetchExpansions,
  qualifyExpansionId,
} from "@/lib/catalog";
import { useCatalogLanguage } from "@/hooks/usePersistentChoice";
import { addCardToBinder, type BinderType } from "@/lib/binders";
import { clearScanSeed, readScanSeed, type ScanSeed } from "@/lib/scan/scan-seed";
import { PageContainer, PageHeader } from "@/components/PageContainer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Panel } from "@/components/ui/Panel";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Skeleton } from "@/components/ui/Skeleton";
import { TcgGameIcon } from "@/components/TcgGameIcon";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { showImageFallback } from "@/lib/card-display";

const TYPE_OPTIONS: { value: BinderType; label: string; description: string }[] = [
  {
    value: "EXPANSION",
    label: "Espansione",
    description: "Checklist completo di una o più espansioni",
  },
  {
    value: "ARTIST",
    label: "Artista",
    description: "Checklist di tutte le carte di un illustratore",
  },
  { value: "GAME", label: "Gioco", description: "Binder libero associato a un gioco" },
  { value: "FREE", label: "Libero", description: "Nessun vincolo, riempilo come vuoi" },
];

// Formati più comuni dei raccoglitori; "Personalizzato" apre righe e colonne.
const FORMAT_PRESETS = [
  { rows: 3, cols: 3, label: "3×3", hint: "9 tasche" },
  { rows: 3, cols: 4, label: "3×4", hint: "12 tasche" },
  { rows: 4, cols: 4, label: "4×4", hint: "16 tasche" },
  { rows: 2, cols: 2, label: "2×2", hint: "4 tasche" },
];

type Step = "type" | "content" | "details";
const STEP_LABELS: Record<Step, string> = {
  type: "Tipo",
  content: "Contenuto",
  details: "Nome e formato",
};

export default function NewBinderPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [type, setType] = useState<BinderType>("EXPANSION");
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [tcgGameCode, setTcgGameCode] = useState("pokemon");
  const [selectedExpansions, setSelectedExpansions] = useState<string[]>([]);
  const [artistQuery, setArtistQuery] = useState("");
  const [artistResults, setArtistResults] = useState<string[]>([]);
  const [artistsLoading, setArtistsLoading] = useState(false);
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null);

  const [games, setGames] = useState<TcgGame[]>([]);
  const [expansions, setExpansions] = useState<Expansion[]>([]);
  const [expansionsLoading, setExpansionsLoading] = useState(true);
  // Espansioni giapponesi e cinesi: caricate solo quando servono.
  const [expansionLang, setExpansionLang] = useCatalogLanguage();
  const [asianExpansions, setAsianExpansions] = useState<
    Partial<Record<CatalogLanguage, Expansion[]>>
  >({});

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [seed, setSeed] = useState<ScanSeed | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("type");
  const [customFormat, setCustomFormat] = useState(false);
  // Nomi delle espansioni scelte, per proporre il nome del binder.
  const [expansionNames, setExpansionNames] = useState<Record<string, string>>({});

  // Il pulsante dell'assistente sale sopra la barra dei comandi su smartphone.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--fab-lift", "3.75rem");
    return () => {
      root.style.removeProperty("--fab-lift");
    };
  }, []);

  useEffect(() => {
    const stored = readScanSeed();
    if (!stored) return;
    setSeed(stored);
    setName(stored.suggestedName);
    setType("FREE");
  }, []);

  useEffect(() => {
    fetch(`${API_URL}/tcg-games`)
      .then((res) => (res.ok ? res.json() : []))
      .then(setGames)
      .catch(() => setGames([]));

    fetch(`${API_URL}/catalog/expansions/recent?limit=50`)
      .then((res) => (res.ok ? res.json() : []))
      .then(setExpansions)
      .catch(() => setExpansions([]))
      .finally(() => setExpansionsLoading(false));
  }, []);

  useEffect(() => {
    const query = artistQuery.trim();
    if (type !== "ARTIST" || query.length < 2) {
      setArtistResults([]);
      setArtistsLoading(false);
      return;
    }

    setArtistsLoading(true);
    const handle = window.setTimeout(() => {
      fetch(`${API_URL}/catalog/illustrators?q=${encodeURIComponent(query)}&limit=20`)
        .then((res) => (res.ok ? res.json() : []))
        .then((names: string[]) => setArtistResults(names))
        .catch(() => setArtistResults([]))
        .finally(() => setArtistsLoading(false));
    }, 250);

    return () => window.clearTimeout(handle);
  }, [artistQuery, type]);

  const missingLang =
    type === "EXPANSION" && expansionLang !== "en" && !asianExpansions[expansionLang]
      ? expansionLang
      : null;
  useEffect(() => {
    if (!missingLang) return;
    let cancelled = false;
    // Tutte le espansioni della lingua, 50 per pagina (il massimo del backend).
    (async () => {
      const items: Expansion[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 10; page++) {
        const result = await fetchExpansions({ limit: 50, cursor, lang: missingLang });
        items.push(...result.items);
        cursor = result.nextCursor;
        if (!cursor) break;
      }
      return items;
    })()
      .catch(() => [])
      .then((items) => {
        if (!cancelled) setAsianExpansions((current) => ({ ...current, [missingLang]: items }));
      });
    return () => {
      cancelled = true;
    };
  }, [missingLang]);

  const visibleExpansions =
    expansionLang === "en" ? expansions : (asianExpansions[expansionLang] ?? []);
  const visibleExpansionsLoading =
    expansionLang === "en" ? expansionsLoading : !asianExpansions[expansionLang];

  function toggleExpansion(id: string, label: string) {
    setExpansionNames((current) => ({ ...current, [id]: label }));
    setSelectedExpansions((prev) =>
      prev.includes(id) ? prev.filter((e) => e !== id) : [...prev, id],
    );
  }

  // Il Libero non ha contenuto da scegliere: si passa dal tipo al nome.
  const steps: Step[] = type === "FREE" ? ["type", "details"] : ["type", "content", "details"];
  const stepIndex = Math.max(0, steps.indexOf(step));
  const isLastStep = stepIndex === steps.length - 1;

  const contentProblem =
    type === "EXPANSION" && selectedExpansions.length === 0
      ? "Seleziona almeno una espansione"
      : type === "ARTIST" && !selectedArtist
        ? "Seleziona un artista"
        : null;

  function suggestedName(): string {
    if (type === "EXPANSION" && selectedExpansions.length > 0) {
      const first = expansionNames[selectedExpansions[0]] ?? "";
      const others = selectedExpansions.length - 1;
      return others > 0 ? `${first} + ${others}` : first;
    }
    if (type === "ARTIST" && selectedArtist) return selectedArtist;
    if (type === "GAME") return games.find((game) => game.code === tcgGameCode)?.name ?? "";
    return "";
  }

  function goTo(next: Step) {
    setError(null);
    if (next === "details" && !name.trim()) setName(suggestedName());
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goNext() {
    if (step === "content" && contentProblem) {
      setError(contentProblem);
      return;
    }
    const next = steps[stepIndex + 1];
    if (next) goTo(next);
  }

  function goBack() {
    const previous = steps[stepIndex - 1];
    if (previous) goTo(previous);
    else router.push("/binders");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isLastStep) {
      goNext();
      return;
    }
    setError(null);

    if (!name.trim()) {
      setError("Inserisci un nome per il binder");
      return;
    }
    if (contentProblem) {
      setStep("content");
      setError(contentProblem);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/binders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          type,
          rows,
          cols,
          ...(type === "GAME" ? { tcgGameCode } : {}),
          ...(type === "EXPANSION" ? { expansionIds: selectedExpansions } : {}),
          ...(type === "ARTIST" && selectedArtist ? { artistName: selectedArtist } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          Array.isArray(data.message)
            ? data.message.join(", ")
            : (data.message ?? "Impossibile creare il binder"),
        );
      }
      if (seed) {
        const expandable = type === "FREE" || type === "GAME";
        const failed: string[] = [];
        for (const card of seed.cards) {
          try {
            await addCardToBinder(data.id, card.id, { expandIfFull: expandable });
          } catch {
            failed.push(card.name);
          }
        }
        clearScanSeed();
        if (failed.length > 0) {
          setCreatedId(data.id);
          setError(`Binder creato. Non ho inserito: ${failed.join(", ")}`);
          setSubmitting(false);
          return;
        }
      }
      router.push(`/binders/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile creare il binder");
      setSubmitting(false);
    }
  }

  const stepper = (
    <ol className="flex items-center gap-2" aria-label="Passaggi">
      {steps.map((item, index) => {
        const done = index < stepIndex;
        const current = index === stepIndex;
        return (
          <li key={item} className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span
              className={cn(
                "h-1 rounded-full transition-colors duration-200",
                done || current ? "bg-accent-text" : "bg-surface-hover",
              )}
              aria-hidden
            />
            <span
              aria-current={current ? "step" : undefined}
              className={cn(
                "text-xs leading-tight",
                current ? "font-medium text-foreground" : "text-foreground-muted",
              )}
            >
              {index + 1}. {STEP_LABELS[item]}
            </span>
          </li>
        );
      })}
    </ol>
  );

  const nextLabel = isLastStep
    ? submitting
      ? "Creazione in corso..."
      : "Crea binder"
    : "Avanti";

  const actions = (
    <>
      <Button type="button" variant="ghost" onClick={goBack} disabled={submitting}>
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {stepIndex === 0 ? "Annulla" : "Indietro"}
      </Button>
      <Button
        type="submit"
        form="new-binder"
        variant="ember"
        disabled={submitting || (step === "content" && Boolean(contentProblem))}
        className="min-w-[9rem] flex-1 sm:flex-none"
      >
        {nextLabel}
        {!isLastStep && <ArrowRight className="h-4 w-4" aria-hidden />}
      </Button>
    </>
  );

  return (
    <PageContainer narrow className="gap-6 sm:gap-8">
      <PageHeader
        eyebrow="Nuovo"
        title="Crea binder"
        description={
          seed
            ? "Il nome è già pronto e le carte scansionate verranno inserite appena crei il binder."
            : "Tre passaggi: tipo, contenuto, nome e formato."
        }
      />

      {seed && (
        <Panel className="flex flex-col gap-3 p-4 sm:p-5">
          <p className="text-sm font-medium text-foreground">Carte dalla scansione</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {seed.cards.map((card) => (
              <div key={card.id} className="w-24 shrink-0">
                <div className="flex aspect-[5/7] items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-border bg-background">
                  {card.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={card.image} alt="" onError={showImageFallback} className="h-full w-full object-contain" />
                  ) : (
                    <span className="px-1 text-center text-[10px] text-foreground-muted">{displayName(card)}</span>
                  )}
                </div>
                <p className="mt-1 truncate text-xs font-medium text-foreground">{displayName(card)}</p>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <Panel elevated className="flex flex-col gap-6 p-5 sm:p-6">
        {stepper}

        <form id="new-binder" onSubmit={handleSubmit} className="flex flex-col gap-6">
          {step === "type" && (
            <StepSection title="Che binder vuoi creare?">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {TYPE_OPTIONS.map((option) => {
                  const selected = type === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setType(option.value);
                        setError(null);
                      }}
                      className={cn(
                        "relative flex min-h-[4.5rem] flex-col gap-1 rounded-[var(--radius-md)] border bg-background p-3 pr-10 text-left transition-[border-color,box-shadow,background-color] duration-150",
                        selected
                          ? "border-accent bg-accent-soft/40 shadow-sm ring-1 ring-accent/20"
                          : "border-border hover:border-border-strong hover:bg-surface-hover",
                      )}
                    >
                      <span className="text-sm font-semibold text-foreground">{option.label}</span>
                      <span className="text-xs leading-snug text-foreground-muted">
                        {option.description}
                      </span>
                      {selected && (
                        <span className="absolute right-3 top-3 inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent-text text-background">
                          <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </StepSection>
          )}

          {step === "content" && (
            <StepSection
              title={
                type === "EXPANSION"
                  ? "Quali espansioni?"
                  : type === "ARTIST"
                    ? "Quale illustratore?"
                    : "Per quale gioco?"
              }
            >
          {type === "GAME" && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-foreground-secondary">Gioco</span>
              <div className="flex flex-col gap-2">
                {games.map((game) => {
                  const selectable = game.status === "ACTIVE";
                  return (
                    <button
                      key={game.code}
                      type="button"
                      disabled={!selectable}
                      onClick={() => setTcgGameCode(game.code)}
                      className={`flex min-h-12 items-center gap-2 rounded-[var(--radius-md)] border bg-background p-3 text-left transition-colors duration-150 ${
                        tcgGameCode === game.code
                          ? "border-accent bg-accent-soft/40 ring-1 ring-accent/20"
                          : "border-border hover:border-border-strong"
                      } ${selectable ? "" : "cursor-not-allowed opacity-50"}`}
                    >
                      <TcgGameIcon
                        icon={game.icon}
                        name={game.name}
                        className="h-7 w-5"
                        emojiClassName="text-base leading-none"
                      />
                      <span className="text-sm font-medium text-foreground">{game.name}</span>
                      {!selectable && (
                        <span className="ml-auto text-xs text-foreground-muted">
                          Presto disponibile
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {type === "EXPANSION" && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-foreground-secondary">
                  Espansioni{" "}
                  <span className="font-mono text-foreground-muted">
                    ({selectedExpansions.length})
                  </span>
                </span>
                <SegmentedControl<CatalogLanguage>
                  label="Lingua delle espansioni"
                  size="sm"
                  value={expansionLang}
                  onChange={setExpansionLang}
                  options={CATALOG_LANGUAGES.map((value) => ({
                    value,
                    label: CATALOG_LANGUAGE_INFO[value].code,
                    title: `Espansioni ${CATALOG_LANGUAGE_INFO[value].adjectivePlural}`,
                  }))}
                />
              </div>
              {visibleExpansionsLoading && (
                <div className="flex flex-col gap-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              )}
              {!visibleExpansionsLoading && visibleExpansions.length === 0 && (
                <p className="rounded-[var(--radius-md)] border border-border bg-background px-3 py-4 text-center text-xs text-foreground-muted">
                  Espansioni non disponibili al momento.
                </p>
              )}
              {!visibleExpansionsLoading && visibleExpansions.length > 0 && (
                <div className="flex max-h-[26rem] flex-col gap-0.5 overflow-y-auto rounded-[var(--radius-md)] border border-border bg-background p-1.5">
                  {visibleExpansions.map((expansion) => {
                    // Le espansioni non inglesi si salvano con il prefisso ("it:", "ja:", "zh-tw:", "zh-cn:").
                    const id = qualifyExpansionId(expansion.id, expansionLang);
                    const checked = selectedExpansions.includes(id);
                    return (
                      <label
                        key={id}
                        className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 transition-colors duration-150 ${
                          checked ? "bg-accent-soft/60" : "hover:bg-surface-hover"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleExpansion(id, displayName(expansion))}
                          className="size-4 accent-accent"
                        />
                        <span className="flex-1 text-sm text-foreground">{displayName(expansion)}</span>
                        {expansionLang !== "en" && (
                          <span className="font-mono text-[11px] text-foreground-muted">
                            {expansion.id}
                          </span>
                        )}
                        <span className="font-mono text-xs text-foreground-muted">
                          {expansion.cardCount.total}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {type === "ARTIST" && (
            <div className="flex flex-col gap-2">
              <Input
                label="Artista"
                id="artist"
                type="search"
                value={artistQuery}
                onChange={(e) => {
                  setArtistQuery(e.target.value);
                  setSelectedArtist(null);
                }}
                placeholder="Cerca un illustratore, es. Mitsuhiro Arita"
              />
              {selectedArtist && (
                <p className="text-sm text-foreground-secondary">
                  Selezionato: <span className="font-medium text-foreground">{selectedArtist}</span>
                </p>
              )}
              {artistsLoading && <Skeleton className="h-10 w-full" />}
              {!artistsLoading && artistQuery.trim().length >= 2 && (
                <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto rounded-[var(--radius-md)] border border-border bg-background p-1.5">
                  {artistResults.length === 0 ? (
                    <p className="px-2.5 py-2 text-sm text-foreground-muted">Nessun artista trovato</p>
                  ) : (
                    artistResults.map((artist) => (
                      <button
                        key={artist}
                        type="button"
                        onClick={() => {
                          setSelectedArtist(artist);
                          setArtistQuery(artist);
                          setName((current) => current.trim() ? current : artist);
                        }}
                        className={`flex min-h-11 items-center rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-sm text-foreground transition-colors duration-150 ${
                          selectedArtist === artist ? "bg-accent-soft/60" : "hover:bg-surface-hover"
                        }`}
                      >
                        {artist}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

            </StepSection>
          )}

          {step === "details" && (
            <StepSection title="Nome e formato">
              <Input
                label="Nome"
                id="name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Es. Scarlet & Violet — Master Set"
              />

              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-foreground-secondary">Tasche per pagina</span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {FORMAT_PRESETS.map((preset) => {
                    const selected = !customFormat && rows === preset.rows && cols === preset.cols;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setCustomFormat(false);
                          setRows(preset.rows);
                          setCols(preset.cols);
                        }}
                        className={cn(
                          "flex flex-col items-center gap-0.5 rounded-[var(--radius-md)] border bg-background px-2 py-2.5 transition-colors duration-150",
                          selected
                            ? "border-accent bg-accent-soft/40 ring-1 ring-accent/20"
                            : "border-border hover:border-border-strong hover:bg-surface-hover",
                        )}
                      >
                        <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                          {preset.label}
                        </span>
                        <span className="text-[11px] text-foreground-muted">{preset.hint}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={customFormat}
                    onClick={() => setCustomFormat(true)}
                    className={cn(
                      "col-span-2 flex flex-col items-center justify-center gap-0.5 rounded-[var(--radius-md)] border bg-background px-2 py-2.5 text-sm font-medium text-foreground transition-colors duration-150 sm:col-span-1",
                      customFormat
                        ? "border-accent bg-accent-soft/40 ring-1 ring-accent/20"
                        : "border-border hover:border-border-strong hover:bg-surface-hover",
                    )}
                  >
                    Personalizzato
                  </button>
                </div>
              </div>

              {customFormat && (
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    label="Righe"
                    id="rows"
                    type="number"
                    min={1}
                    max={10}
                    inputMode="numeric"
                    value={rows}
                    onChange={(e) => setRows(Number(e.target.value))}
                    className="font-mono"
                  />
                  <Input
                    label="Colonne"
                    id="cols"
                    type="number"
                    min={1}
                    max={10}
                    inputMode="numeric"
                    value={cols}
                    onChange={(e) => setCols(Number(e.target.value))}
                    className="font-mono"
                  />
                </div>
              )}
            </StepSection>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-[var(--radius-md)] bg-danger-soft px-3 py-2 text-sm text-danger-foreground"
            >
              {error}
            </p>
          )}
          {createdId && (
            <Button href={`/binders/${createdId}`} variant="secondary">
              Apri il binder creato
            </Button>
          )}
        </form>

        <div className="hidden items-center justify-between gap-3 border-t border-border pt-5 md:flex">
          {actions}
        </div>
      </Panel>

      {/* Su smartphone i comandi restano a portata di pollice, sopra la barra in basso. */}
      <div className="h-16 md:hidden" aria-hidden />
      <div className="fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-20 px-3 md:hidden">
        <div className="mx-auto flex max-w-md items-center gap-2 rounded-full border border-border-strong/70 bg-surface/90 p-1.5 shadow-lg backdrop-blur-xl">
          {actions}
        </div>
      </div>
    </PageContainer>
  );
}

function StepSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex animate-fade-in flex-col gap-4">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}
