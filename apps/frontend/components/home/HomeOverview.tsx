"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Coins, Plus, Target } from "lucide-react";
import { fetchBinders, type BinderListItem } from "@/lib/binders";
import { euro, fetchCollectionSummary, type CollectionSummary } from "@/lib/collection";
import { Button } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Skeleton } from "@/components/ui/Skeleton";
import { showImageFallback } from "@/lib/card-display";

type Overview = { summary: CollectionSummary; binders: BinderListItem[] };

type Goal = {
  id: string;
  name: string;
  cover: string | null;
  owned: number;
  total: number;
  missing: number;
  missingCost: number;
};

/**
 * Apertura della Home: quanto vale la collezione (i dettagli sono in
 * Collezione) e i binder da completare, i più vicini al traguardo per primi.
 */
export function HomeOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchCollectionSummary(), fetchBinders()])
      .then(([summary, binders]) => {
        if (!cancelled) setData({ summary, binders });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (failed) {
    return (
      <p className="rounded-[var(--radius-lg)] border border-border bg-surface px-4 py-3 text-sm text-foreground-muted">
        Riepilogo della collezione non disponibile al momento.
      </p>
    );
  }

  if (!data) {
    return (
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]" role="status" aria-label="Caricamento della collezione">
        <Skeleton className="h-40 rounded-[var(--radius-lg)]" />
        <Skeleton className="h-40 rounded-[var(--radius-lg)]" />
      </div>
    );
  }

  const covers = new Map(data.binders.map((b) => [b.id, b.cover.image ?? b.cover.logo]));
  const goals: Goal[] = data.summary.binders
    .flatMap((b) =>
      b.checklist && b.checklist.total > 0 && b.checklist.missing > 0
        ? [
            {
              id: b.id,
              name: b.name,
              cover: covers.get(b.id) ?? null,
              owned: b.checklist.owned,
              total: b.checklist.total,
              missing: b.checklist.missing,
              missingCost: b.checklist.missingCost,
            },
          ]
        : [],
    )
    .sort((a, b) => b.owned / b.total - a.owned / a.total)
    .slice(0, 3);
  const completed = data.summary.binders.filter(
    (b) => b.checklist && b.checklist.total > 0 && b.checklist.missing === 0,
  ).length;

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <Link
        href="/collezione"
        className="group relative flex flex-col justify-between gap-6 overflow-hidden rounded-[var(--radius-lg)] border border-ember/25 bg-surface p-5 shadow-xs transition-colors hover:border-ember/40"
      >
        <span
          className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgba(234,166,24,0.16),transparent_70%)]"
          aria-hidden
        />
        <span className="flex items-center justify-between gap-2">
          <span className="eyebrow">La tua collezione</span>
          <Coins className="h-4 w-4 text-foreground-muted" aria-hidden />
        </span>
        <span className="flex flex-col gap-1">
          <span className="text-3xl font-semibold tabular-nums tracking-tight text-ember sm:text-4xl">
            {euro.format(data.summary.value)}
          </span>
          <span className="text-sm text-foreground-secondary">
            {data.summary.copies.toLocaleString("it-IT")} carte in {data.summary.binders.length}{" "}
            binder · tendenza Cardmarket
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-[13px] font-medium text-foreground-muted transition-colors group-hover:text-foreground">
          Valore, doppioni e CSV
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
      </Link>

      <section
        aria-labelledby="goals"
        className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-xs sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="goals" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-foreground">
            <Target className="h-4 w-4 text-accent-text" aria-hidden />
            Da completare
          </h2>
          {completed > 0 && (
            <span className="text-xs text-success">
              {completed} {completed === 1 ? "binder completato" : "binder completati"}
            </span>
          )}
        </div>

        {goals.length === 0 ? (
          <div className="flex flex-1 flex-col items-start justify-center gap-3 py-2">
            <p className="text-sm text-foreground-muted">
              {completed > 0
                ? "Hai completato tutti i tuoi binder checklist. Ne inizi un altro?"
                : "Crea un binder di un'espansione o di un artista: qui vedrai quanto ti manca per completarlo."}
            </p>
            <Button href="/binders/new" variant="secondary" size="sm">
              <Plus className="h-4 w-4" aria-hidden />
              Nuovo binder
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col gap-1">
            {goals.map((goal) => {
              const percent = (goal.owned / goal.total) * 100;
              return (
                <li key={goal.id}>
                  <Link
                    href={`/binders/${goal.id}`}
                    className="group flex items-center gap-3 rounded-[var(--radius-md)] p-2 transition-colors hover:bg-surface-hover"
                  >
                    <span className="relative flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[6px] bg-sunken">
                      {goal.cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={goal.cover} alt="" onError={showImageFallback} loading="lazy" className="h-full w-full object-contain" />
                      ) : (
                        <BookOpen className="h-4 w-4 text-foreground-muted" aria-hidden />
                      )}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">{goal.name}</span>
                        <span className="shrink-0 text-xs font-medium tabular-nums text-foreground-secondary">
                          {Math.floor(percent)}%
                        </span>
                      </span>
                      <ProgressBar value={percent} label={`Completamento ${goal.name}`} />
                      <span className="text-xs text-foreground-muted">
                        {goal.missing === 1 ? "Manca 1 carta" : `Mancano ${goal.missing} carte`}
                        {goal.missingCost > 0 && ` · ~${euro.format(goal.missingCost)}`}
                      </span>
                    </span>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-foreground-muted transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                      aria-hidden
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
