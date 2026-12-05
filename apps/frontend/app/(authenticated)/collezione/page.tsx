"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, Upload } from "lucide-react";
import {
  euro,
  fetchCollectionSummary,
  fetchDuplicates,
  importCollectionCsv,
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
import { PageContainer, PageHeader } from "@/components/PageContainer";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; summary: CollectionSummary; duplicates: Duplicate[] };

const PANEL = "flex flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-4";

export default function CollectionPage() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [binderId, setBinderId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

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

  return (
    <PageContainer className="gap-8">
      <PageHeader
        eyebrow="Collezione"
        title="Valore e statistiche"
        description="Stime basate sulla tendenza Cardmarket. Lingua e condizione non cambiano il prezzo."
        action={
          // Download diretto: non è una pagina da gestire con il router.
          <a
            href="/api/collection/export"
            className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-md)] border border-border bg-surface px-4 text-sm font-medium text-foreground hover:bg-surface-hover"
          >
            <Download className="h-4 w-4" aria-hidden />
            Esporta CSV
          </a>
        }
      />

      {state.status === "loading" && <Skeleton className="h-40 w-full" />}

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

      {state.status === "ready" && (
        <>
          <div className={PANEL}>
            <p className="text-sm text-foreground-muted">Valore totale</p>
            <p className="font-mono text-3xl font-semibold text-foreground">
              {euro.format(state.summary.value)}
            </p>
            <p className="text-sm text-foreground-muted">
              {state.summary.copies} carte possedute
              {state.summary.unpriced > 0 && ` · ${state.summary.unpriced} senza prezzo`}
            </p>
          </div>

          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-foreground">Binder</h2>
            {state.summary.binders.length === 0 && <EmptyState title="Non hai ancora un binder" />}
            {state.summary.binders.map((binder) => {
              const list = binder.checklist;
              const percent = list && list.total > 0 ? Math.floor((list.owned / list.total) * 100) : 0;
              return (
                <Link key={binder.id} href={`/binders/${binder.id}`} className={`${PANEL} hover:bg-surface-hover`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-medium text-foreground">{binder.name}</span>
                    <span className="font-mono text-foreground">{euro.format(binder.value)}</span>
                  </div>
                  {list ? (
                    <>
                      <progress className="h-2 w-full accent-[var(--color-accent)]" max={100} value={percent} />
                      <p className="text-sm text-foreground-muted">
                        {percent}% · {list.owned}/{list.total} · {list.missing} mancanti, circa{" "}
                        {euro.format(list.missingCost)}
                        {list.missingUnpriced > 0 && ` (${list.missingUnpriced} senza prezzo)`}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-foreground-muted">{binder.copies} carte</p>
                  )}
                </Link>
              );
            })}
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-foreground">
              Doppioni ({state.duplicates.length})
            </h2>
            {state.duplicates.length === 0 && (
              <p className="text-sm text-foreground-muted">Nessuna carta in più copie.</p>
            )}
            {state.duplicates.map((card) => (
              <div
                key={[card.cardId, card.variant, card.language, card.condition].join("|")}
                className="flex items-center gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-3"
              >
                {card.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={card.image} alt="" className="h-16 w-12 shrink-0 object-contain" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{card.name}</p>
                  <p className="truncate text-xs text-foreground-muted">
                    {[
                      `${card.setName} ${card.number}`.trim(),
                      optionLabel(VARIANT_OPTIONS, card.variant),
                      optionLabel(LANGUAGE_OPTIONS, card.language),
                      optionLabel(CONDITION_OPTIONS, card.condition),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="truncate text-xs text-foreground-muted">{card.binders.join(", ")}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm text-foreground">+{card.extra}</p>
                  <p className="font-mono text-xs text-foreground-muted">
                    {card.extraValue === null ? "—" : euro.format(card.extraValue)}
                  </p>
                </div>
              </div>
            ))}
          </section>

          {state.summary.binders.length > 0 && (
            <section className={PANEL}>
              <h2 className="text-sm font-semibold text-foreground">Importa da CSV</h2>
              <p className="text-sm text-foreground-muted">
                Serve la colonna card_id; quantity, condition, language e variant sono facoltative.
                Il formato è quello dell&apos;esportazione. Massimo 500 carte per volta.
              </p>
              <Select label="Binder di destinazione" value={binderId} onChange={(e) => setBinderId(e.target.value)}>
                <option value="">Seleziona un binder…</option>
                {state.summary.binders.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
              <input
                type="file"
                accept=".csv,text/csv"
                aria-label="File CSV"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="text-sm text-foreground-muted"
              />
              <Button variant="primary" onClick={handleImport} disabled={importing || !file || !binderId}>
                <Upload className="h-4 w-4" aria-hidden />
                {importing ? "Importazione..." : "Importa"}
              </Button>
              {importError && <p className="text-sm text-danger-foreground">{importError}</p>}
              {result && (
                <div role="status" className="text-sm text-foreground-secondary">
                  <p>
                    Importate {result.imported} righe
                    {result.pagesAdded > 0 && `, aggiunte ${result.pagesAdded} pagine`}.
                  </p>
                  {result.rejected.length > 0 && <p>Carte non riconosciute: {result.rejected.join(", ")}</p>}
                  {result.errors.slice(0, 10).map((e) => (
                    <p key={e.line}>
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
