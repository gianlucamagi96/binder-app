"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import {
  Award,
  BookOpen,
  ChevronRight,
  Coins,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Target,
  Upload,
} from "lucide-react";
import {
  euro,
  fetchCollectionSummary,
  fetchDuplicates,
  importCollectionCsv,
  type BinderValue,
  type CollectionSummary,
  type Duplicate,
  type ImportResult,
} from "@/lib/collection";
import {
  CONDITION_OPTIONS,
  LANGUAGE_OPTIONS,
  VARIANT_OPTIONS,
  optionLabel,
} from "@/lib/card-attributes";
import { cn } from "@/lib/cn";
import { usePersistentChoice } from "@/hooks/usePersistentChoice";
import { PageContainer, PageHeader } from "@/components/PageContainer";
import { CardImage } from "@/components/cards/CardImage";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { CircleButton } from "@/components/ui/CircleButton";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatTile } from "@/components/ui/StatTile";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; summary: CollectionSummary; duplicates: Duplicate[] };

type BinderSort = "value" | "completion" | "name";

const TYPE_LABELS: Record<string, string> = {
  GAME: "Gioco",
  EXPANSION: "Espansione",
  ARTIST: "Artista",
  FREE: "Libero",
  COLLECTION: "Le mie carte",
};

const HIDDEN_VALUE = "€ ••••";

/**
 * Testata della collezione su smartphone: il valore totale in grande (si può
 * nascondere, per esempio in pubblico) e le azioni della pagina in cerchi.
 */
function CollectionHero({
  summary,
  hidden,
  onToggleHidden,
}: {
  summary: CollectionSummary | null;
  hidden: boolean;
  onToggleHidden: () => void;
}) {
  return (
    <section
      aria-labelledby="collection-hero"
      className="flex flex-col items-center gap-5 pt-2 text-center md:hidden"
    >
      <div className="flex flex-col items-center gap-1">
        <h1 id="collection-hero" className="font-display text-xl font-semibold text-foreground">
          La mia <span className="text-accent-text">collezione</span>
        </h1>
        <div className="flex items-center gap-3">
          {summary ? (
            <p className="font-display text-[2.75rem] font-bold leading-tight tracking-tight text-foreground tabular-nums">
              {hidden ? HIDDEN_VALUE : euro.format(summary.value)}
            </p>
          ) : (
            <Skeleton className="my-2 h-11 w-44" />
          )}
          <button
            type="button"
            onClick={onToggleHidden}
            aria-pressed={hidden}
            aria-label={hidden ? "Mostra il valore" : "Nascondi il valore"}
            title={hidden ? "Mostra il valore" : "Nascondi il valore"}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-hover text-foreground-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text"
          >
            {hidden ? (
              <EyeOff className="h-4 w-4" aria-hidden />
            ) : (
              <Eye className="h-4 w-4" aria-hidden />
            )}
          </button>
        </div>
        {summary && (
          <p className="text-xs text-foreground-muted">
            {summary.copies.toLocaleString("it-IT")} carte · {summary.binders.length} binder ·
            tendenza Cardmarket
          </p>
        )}
      </div>
      <div className="flex w-full max-w-sm justify-around">
        <CircleButton label="Binder" caption="Binder" href="/binders" size="lg">
          <BookOpen aria-hidden />
        </CircleButton>
        <CircleButton label="Doppioni" caption="Doppioni" href="#doppioni" size="lg">
          <Copy aria-hidden />
        </CircleButton>
        {summary && summary.binders.length > 0 && (
          <CircleButton label="Importa CSV" caption="Importa" href="#importa" size="lg">
            <Upload aria-hidden />
          </CircleButton>
        )}
        <CircleButton
          label="Esporta CSV"
          caption="Esporta"
          href="/api/collection/export"
          download
          size="lg"
        >
          <Download aria-hidden />
        </CircleButton>
      </div>
    </section>
  );
}

const completion = (binder: BinderValue) =>
  binder.checklist && binder.checklist.total > 0
    ? Math.floor((binder.checklist.owned / binder.checklist.total) * 100)
    : null;

export default function CollectionPage() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [binderId, setBinderId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [binderSort, setBinderSort] = useState<BinderSort>("value");
  const [valueVisibility, setValueVisibility] = usePersistentChoice(
    "binder.collectionValue",
    ["shown", "hidden"] as const,
    "shown",
  );
  const valueHidden = valueVisibility === "hidden";
  const fileInputId = useId();

  const load = useCallback(
    () =>
      Promise.all([fetchCollectionSummary(), fetchDuplicates()])
        .then(([summary, duplicates]) => setState({ status: "ready", summary, duplicates }))
        .catch((err: Error) => setState({ status: "error", message: err.message })),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  async function handleImport() {
    if (!file || !binderId) return;
    setImporting(true);
    setResult(null);
    setImportError(null);
    try {
      setResult(await importCollectionCsv(binderId, await file.text()));
      await load();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Importazione fallita");
    } finally {
      setImporting(false);
    }
  }

  const ready = state.status === "ready" ? state : null;

  const sortedBinders = useMemo(() => {
    if (!ready) return [];
    const list = [...ready.summary.binders];
    if (binderSort === "value") list.sort((a, b) => b.value - a.value);
    if (binderSort === "name") list.sort((a, b) => a.name.localeCompare(b.name, "it"));
    if (binderSort === "completion")
      list.sort((a, b) => (completion(b) ?? -1) - (completion(a) ?? -1));
    return list;
  }, [ready, binderSort]);

  const totals = useMemo(() => {
    if (!ready) return null;
    const checklists = ready.summary.binders.flatMap((b) => (b.checklist ? [b.checklist] : []));
    return {
      missing: checklists.reduce((sum, c) => sum + c.missing, 0),
      missingCost: checklists.reduce((sum, c) => sum + c.missingCost, 0),
      checklists: checklists.length,
      extraCopies: ready.duplicates.reduce((sum, d) => sum + d.extra, 0),
      extraValue: ready.duplicates.reduce((sum, d) => sum + (d.extraValue ?? 0), 0),
    };
  }, [ready]);

  const sortedDuplicates = useMemo(
    () =>
      ready
        ? [...ready.duplicates].sort((a, b) => (b.extraValue ?? -1) - (a.extraValue ?? -1))
        : [],
    [ready],
  );

  return (
    <PageContainer className="gap-8 md:gap-10">
      <CollectionHero
        summary={state.status === "ready" ? state.summary : null}
        hidden={valueHidden}
        onToggleHidden={() => setValueVisibility(valueHidden ? "shown" : "hidden")}
      />

      <div className="hidden md:block">
        <PageHeader
          eyebrow="Valore e statistiche"
          title="La mia collezione"
          description="Stime basate sulla tendenza Cardmarket. Lingua e condizione non cambiano il prezzo."
          action={
            <>
              {ready && ready.summary.binders.length > 0 && (
                <a href="#importa" className={buttonClasses({ variant: "secondary" })}>
                  <Upload className="h-4 w-4" aria-hidden />
                  Importa CSV
                </a>
              )}
              {/* Download diretto: non è una pagina da gestire con il router. */}
              <a href="/api/collection/export" className={buttonClasses({ variant: "secondary" })}>
                <Download className="h-4 w-4" aria-hidden />
                Esporta CSV
              </a>
            </>
          }
        />
      </div>

      {state.status === "loading" && (
        <div className="flex flex-col gap-6" role="status" aria-label="Calcolo della collezione">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-[6.5rem] rounded-[var(--radius-lg)]" />
            ))}
          </div>
          <Skeleton className="h-64 w-full rounded-[var(--radius-lg)]" />
          <p className="text-sm text-foreground-muted">
            Il primo calcolo può richiedere qualche secondo.
          </p>
        </div>
      )}

      {state.status === "error" && (
        <EmptyState
          tone="error"
          title={state.message}
          action={
            <Button variant="secondary" onClick={load}>
              Riprova
            </Button>
          }
        />
      )}

      {ready && totals && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {/* Su smartphone il valore è già in grande nella testata. */}
            <div className="hidden md:block">
              <StatTile
                emphasis
                className="h-full"
                label="Valore totale"
                value={valueHidden ? HIDDEN_VALUE : euro.format(ready.summary.value)}
                hint={
                  ready.summary.unpriced > 0
                    ? `${ready.summary.unpriced} carte senza prezzo`
                    : "Tutte le carte hanno un prezzo"
                }
                icon={<Coins />}
              />
            </div>
            <StatTile
              label="Carte possedute"
              value={ready.summary.copies.toLocaleString("it-IT")}
              hint={`In ${ready.summary.binders.length} binder`}
              icon={<BookOpen />}
            />
            <StatTile
              label="Copie extra"
              value={totals.extraCopies.toLocaleString("it-IT")}
              hint={`Valore ~${euro.format(totals.extraValue)}`}
              icon={<Copy />}
            />
            <StatTile
              className="col-span-2 md:col-span-1"
              label="Per completare"
              value={totals.checklists > 0 ? euro.format(totals.missingCost) : "—"}
              hint={
                totals.checklists > 0
                  ? `${totals.missing} carte mancanti`
                  : "Nessun binder con checklist"
              }
              icon={<Target />}
            />
          </div>

          {/* Anche l'accesso alla sezione gradate da smartphone. */}
          <Link
            href="/gradate"
            className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-border bg-surface px-4 py-3 transition-colors hover:bg-surface-hover"
          >
            <Award className="h-5 w-5 shrink-0 text-accent-text" aria-hidden />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-semibold text-foreground">Carte gradate</span>
              <span className="text-xs text-foreground-muted">
                {ready.summary.graded
                  ? `${ready.summary.graded} ${ready.summary.graded === 1 ? "copia gradata" : "copie gradate"} nei binder` +
                    (ready.summary.gradedAtRawPrice
                      ? ` · ${ready.summary.gradedAtRawPrice} valutate al prezzo della carta non gradata (nessuna inserzione per quel voto)`
                      : " · valutate con i prezzi richiesti su eBay")
                  : "Prezzi per voto, population e verifica dei certificati PSA, BGS, CGC, CCC e GRAAD"}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-foreground-muted" aria-hidden />
          </Link>

          <section className="flex flex-col gap-4" aria-labelledby="binders-title">
            <SectionHeader
              id="binders-title"
              icon={<BookOpen />}
              title="Binder"
              count={ready.summary.binders.length}
              action={
                ready.summary.binders.length > 1 && (
                  <SegmentedControl<BinderSort>
                    label="Ordina i binder"
                    size="sm"
                    value={binderSort}
                    onChange={setBinderSort}
                    options={[
                      { value: "value", label: "Valore" },
                      { value: "completion", label: "Completamento" },
                      { value: "name", label: "Nome" },
                    ]}
                  />
                )
              }
            />
            {ready.summary.binders.length === 0 ? (
              <EmptyState
                title="Non hai ancora un binder"
                description="Crea un binder per iniziare a tracciare valore e completamento."
                action={
                  <Button href="/binders/new" variant="ember">
                    Crea binder
                  </Button>
                }
              />
            ) : (
              <div className="overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-sunken/60 text-[11px] uppercase tracking-wider text-foreground-muted">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Binder
                      </th>
                      <th
                        scope="col"
                        className="hidden w-[28%] px-4 py-2.5 font-medium md:table-cell"
                      >
                        Completamento
                      </th>
                      <th
                        scope="col"
                        className="hidden px-4 py-2.5 text-right font-medium lg:table-cell"
                      >
                        Per completarlo
                      </th>
                      <th
                        scope="col"
                        className="hidden px-4 py-2.5 text-right font-medium sm:table-cell"
                      >
                        Quota
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">
                        Valore
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {sortedBinders.map((binder) => {
                      const list = binder.checklist;
                      const percent = completion(binder);
                      const share =
                        ready.summary.value > 0 ? (binder.value / ready.summary.value) * 100 : 0;
                      return (
                        <tr key={binder.id} className="transition-colors hover:bg-surface-hover/50">
                          <td className="px-4 py-3">
                            <Link
                              href={`/binders/${binder.id}`}
                              className="font-medium text-foreground hover:underline"
                            >
                              {binder.name}
                            </Link>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-foreground-muted">
                              <Badge>{TYPE_LABELS[binder.type] ?? binder.type}</Badge>
                              <span className="font-mono tabular-nums">{binder.copies} carte</span>
                              {Boolean(binder.alsoElsewhere) && (
                                <span>· altre {binder.alsoElsewhere} contate in un altro binder</span>
                              )}
                              {binder.unpriced > 0 && <span>· {binder.unpriced} senza prezzo</span>}
                            </div>
                            {list && percent !== null && (
                              <div className="mt-2 flex items-center gap-2 md:hidden">
                                <ProgressBar
                                  value={percent}
                                  label={`Completamento ${binder.name}`}
                                  tone={percent >= 100 ? "success" : "accent"}
                                />
                                <span className="shrink-0 font-mono text-[11px] tabular-nums">
                                  {percent}%
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="hidden px-4 py-3 md:table-cell">
                            {list && percent !== null ? (
                              <div className="flex flex-col gap-1.5">
                                <ProgressBar
                                  value={percent}
                                  label={`Completamento ${binder.name}`}
                                  tone={percent >= 100 ? "success" : "accent"}
                                />
                                <span className="font-mono text-[11px] tabular-nums text-foreground-muted">
                                  {percent}% · {list.owned}/{list.total} · {list.missing} mancanti
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-foreground-muted">Senza checklist</span>
                            )}
                          </td>
                          <td className="hidden px-4 py-3 text-right lg:table-cell">
                            {list ? (
                              <span className="tabular-nums text-foreground-secondary">
                                ~{euro.format(list.missingCost)}
                                {list.missingUnpriced > 0 && (
                                  <span className="block text-[11px] text-foreground-muted">
                                    {list.missingUnpriced} senza prezzo
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="text-foreground-muted">—</span>
                            )}
                          </td>
                          <td className="hidden px-4 py-3 text-right sm:table-cell">
                            <span className="font-mono text-xs tabular-nums text-foreground-muted">
                              {share.toLocaleString("it-IT", { maximumFractionDigits: share > 0 && share < 1 ? 1 : 0 })}%
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className="font-semibold tabular-nums text-foreground">
                              {euro.format(binder.value)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section
            id="doppioni"
            className="flex scroll-mt-24 flex-col gap-4"
            aria-labelledby="duplicates-title"
          >
            <SectionHeader
              id="duplicates-title"
              icon={<Copy />}
              title="Doppioni"
              count={ready.duplicates.length}
              description={
                ready.duplicates.length > 0
                  ? `${totals.extraCopies} ${totals.extraCopies === 1 ? "copia" : "copie"} in più, valore stimato ${euro.format(totals.extraValue)}. Ordinati per valore.`
                  : undefined
              }
            />
            {ready.duplicates.length === 0 ? (
              <EmptyState compact title="Nessuna carta in più copie" />
            ) : (
              <ul className="grid-panels">
                {sortedDuplicates.map((card) => (
                  <li
                    key={[card.cardId, card.variant, card.language, card.condition].join("|")}
                    className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-2.5 pr-4"
                  >
                    <div className="card-radius relative aspect-[5/7] w-14 shrink-0 overflow-hidden bg-sunken">
                      <CardImage src={card.image} name={card.name} sizes="3.5rem" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{card.name}</p>
                      <p className="truncate text-xs text-foreground-muted">
                        {card.setName}
                        {card.number && <span className="font-mono"> #{card.number}</span>}
                      </p>
                      <p className="truncate text-[11px] text-foreground-muted">
                        {[
                          optionLabel(VARIANT_OPTIONS, card.variant),
                          optionLabel(LANGUAGE_OPTIONS, card.language),
                          optionLabel(CONDITION_OPTIONS, card.condition),
                        ]
                          .filter(Boolean)
                          .join(" · ") || card.binders.join(", ")}
                      </p>
                      {(card.variant || card.language || card.condition) && (
                        <p className="truncate text-[11px] text-foreground-muted">
                          {card.binders.join(", ")}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-sm font-medium tabular-nums text-foreground">
                        +{card.extra}
                      </p>
                      <p className="text-xs tabular-nums text-foreground-muted">
                        {card.extraValue === null ? "—" : euro.format(card.extraValue)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {ready.summary.binders.length > 0 && (
            <section
              id="importa"
              aria-labelledby="import-title"
              className="flex scroll-mt-24 flex-col gap-4 rounded-[var(--radius-xl)] border border-border bg-surface p-5 sm:p-6"
            >
              <SectionHeader
                id="import-title"
                icon={<FileSpreadsheet />}
                title="Importa da CSV"
                description="Serve la colonna card_id; quantity, condition, language e variant sono facoltative. Il formato è quello dell'esportazione. Massimo 500 carte per volta."
              />
              <div className="grid gap-4 md:grid-cols-2">
                <Select
                  label="Binder di destinazione"
                  value={binderId}
                  onChange={(e) => setBinderId(e.target.value)}
                >
                  <option value="">Seleziona un binder…</option>
                  {ready.summary.binders.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium text-foreground-secondary">
                    File CSV
                  </span>
                  <label
                    htmlFor={fileInputId}
                    className={cn(
                      "flex h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-dashed px-3 text-sm transition-colors focus-within:border-accent hover:border-border-strong",
                      file
                        ? "border-accent/40 text-foreground"
                        : "border-border text-foreground-muted",
                    )}
                  >
                    <Upload className="h-4 w-4 shrink-0" aria-hidden />
                    <span className="truncate">{file ? file.name : "Scegli un file .csv"}</span>
                    <input
                      id={fileInputId}
                      type="file"
                      accept=".csv,text/csv"
                      aria-label="File CSV"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  onClick={handleImport}
                  disabled={importing || !file || !binderId}
                >
                  <Upload className="h-4 w-4" aria-hidden />
                  {importing ? "Importazione…" : "Importa"}
                </Button>
                {!binderId && file && (
                  <span className="text-xs text-foreground-muted">
                    Scegli il binder di destinazione.
                  </span>
                )}
              </div>
              {importError && (
                <p
                  className="rounded-[var(--radius-md)] bg-danger-soft px-3 py-2 text-sm text-danger-foreground"
                  role="alert"
                >
                  {importError}
                </p>
              )}
              {result && (
                <div
                  role="status"
                  className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-success/25 bg-success-soft px-3 py-2.5 text-sm text-foreground-secondary"
                >
                  <p className="font-medium text-foreground">
                    Importate {result.imported} righe
                    {result.pagesAdded > 0 && `, aggiunte ${result.pagesAdded} pagine`}.
                  </p>
                  {result.rejected.length > 0 && (
                    <p>Carte non riconosciute: {result.rejected.join(", ")}</p>
                  )}
                  {result.errors.slice(0, 10).map((e) => (
                    <p key={e.line} className="text-danger-foreground">
                      Riga {e.line}: {e.message}
                    </p>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </PageContainer>
  );
}
