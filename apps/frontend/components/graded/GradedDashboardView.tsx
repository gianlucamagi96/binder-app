"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Award, Eye } from "lucide-react";
import { displayName } from "@/lib/catalog";
import { euro } from "@/lib/collection";
import { COMPANY_INFO, fetchGradedDashboard, gradeLabel, gradedBadge, type GradedDashboard } from "@/lib/graded";
import { CardImage } from "@/components/cards/CardImage";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatTile } from "@/components/ui/StatTile";
import { HorizontalBars, Sparkline } from "@/components/graded/charts";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: GradedDashboard };

const multiplier = (value: number) => `×${value.toLocaleString("it-IT", { maximumFractionDigits: 1 })}`;

export function GradedDashboardView({ onOpenCard }: { onOpenCard: (cardId: string) => void }) {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(() => {
    fetchGradedDashboard()
      .then((data) => setState({ status: "ready", data }))
      .catch((error: Error) => setState({ status: "error", message: error.message }));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (state.status === "loading") {
    return (
      <div className="flex flex-col gap-4" role="status" aria-label="Caricamento statistiche">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
        <p className="text-xs text-foreground-muted">Leggo le inserzioni eBay delle gradate: la prima volta può volerci qualche secondo.</p>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <EmptyState
        tone="error"
        title="Statistiche non disponibili"
        description={state.message}
        action={
          <Button variant="secondary" onClick={() => { setState({ status: "loading" }); load(); }}>
            Riprova
          </Button>
        }
      />
    );
  }

  const { owned, companies, cards, truncated } = state.data;
  if (owned.count === 0 && cards.length === 0) {
    return (
      <EmptyState
        icon={<Award className="h-6 w-6" strokeWidth={1.75} aria-hidden />}
        title="Ancora niente da mostrare"
        description="Segna una carta come gradata nell'editor di una tasca del binder, oppure cerca una carta qui e tocca «Segui»: la panoramica raccoglierà prezzi e andamento delle loro gradate."
        action={
          <Button variant="ember" onClick={() => onOpenCard("")}>
            Cerca una carta
          </Button>
        }
      />
    );
  }

  const premium = owned.value - owned.rawValue;
  const totalListings = companies.reduce((t, c) => t + c.listings, 0);

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Le tue gradate"
          value={euro.format(owned.value)}
          hint={
            owned.count === 0
              ? "Nessuna gradata nei binder"
              : `${owned.count} ${owned.count === 1 ? "carta" : "carte"}${owned.unpriced > 0 ? ` · ${owned.unpriced} al prezzo non gradato` : ""}`
          }
          emphasis
        />
        <StatTile
          label="Premio di gradazione"
          value={
            owned.count === 0 ? "—" : (
              <span className={premium >= 0 ? "text-success" : "text-danger-foreground"}>
                {premium >= 0 ? "+" : "−"}
                {euro.format(Math.abs(premium))}
              </span>
            )
          }
          hint={owned.count === 0 ? "Rispetto alle stesse carte non gradate" : `Contro ${euro.format(owned.rawValue)} da non gradate`}
        />
        <StatTile label="Carte seguite" value={cards.filter((c) => c.watched).length} hint={`${cards.length} nelle statistiche`} />
        <StatTile
          label="Inserzioni analizzate"
          value={totalListings.toLocaleString("it-IT")}
          hint="Gradate in vendita ora su eBay"
        />
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="flex flex-col gap-4 p-4 sm:p-5">
          <div>
            <h2 className="font-display text-base font-semibold text-foreground">Inserzioni per società</h2>
            <p className="mt-0.5 text-xs text-foreground-muted">Quante gradate di queste carte sono in vendita ora, per società.</p>
          </div>
          <HorizontalBars
            label="Inserzioni per società"
            rows={companies.map((c) => ({
              key: c.company,
              label: COMPANY_INFO[c.company].short,
              value: c.listings,
              detail: totalListings > 0 ? `${Math.round((c.listings / totalListings) * 100)}%` : undefined,
            }))}
          />
        </Panel>

        <Panel className="flex flex-col gap-4 p-4 sm:p-5">
          <div>
            <h2 className="font-display text-base font-semibold text-foreground">Quanto vale un 10</h2>
            <p className="mt-0.5 text-xs text-foreground-muted">
              Mediana di quante volte il 10 di ogni società vale la stessa carta non gradata (tendenza Cardmarket).
            </p>
          </div>
          {companies.some((c) => c.tenMultiplier !== null) ? (
            <HorizontalBars
              label="Moltiplicatore del 10 per società"
              format={multiplier}
              rows={companies
                .filter((c) => c.tenMultiplier !== null)
                .map((c) => ({
                  key: c.company,
                  label: COMPANY_INFO[c.company].short,
                  value: c.tenMultiplier ?? 0,
                  detail: `su ${c.tenSamples} ${c.tenSamples === 1 ? "carta" : "carte"}`,
                }))}
            />
          ) : (
            <p className="text-sm text-foreground-muted">Servono carte con inserzioni di voto 10 e un prezzo non gradato.</p>
          )}
        </Panel>
      </div>

      {owned.rows.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="owned-graded">
          <h2 id="owned-graded" className="font-display text-lg font-semibold text-foreground">
            Le tue gradate
          </h2>
          <ul className="flex flex-col gap-2">
            {owned.rows.map((row) => (
              <li key={row.slotId}>
                <button
                  type="button"
                  onClick={() => onOpenCard(row.cardId)}
                  className="flex w-full items-center gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-2.5 text-left transition-colors hover:bg-surface-hover"
                >
                  <span className="card-radius relative aspect-[5/7] w-11 shrink-0 overflow-hidden bg-sunken">
                    <CardImage src={row.card?.image ?? null} name={row.card ? displayName(row.card) : row.cardId} sizes="2.75rem" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-sm font-semibold text-foreground">
                      {row.card ? displayName(row.card) : row.cardId}
                    </span>
                    <span className="truncate text-xs text-foreground-muted">
                      {row.card?.set.name} · in «{row.binderName}»{row.certNumber ? ` · cert. ${row.certNumber}` : ""}
                    </span>
                  </span>
                  <Badge tone="ember">{gradedBadge(row.company, row.grade)}</Badge>
                  <span className="w-24 shrink-0 text-right text-sm tabular-nums">
                    {row.price !== null ? (
                      <span className="font-semibold text-foreground">{euro.format(row.price)}</span>
                    ) : (
                      <span className="text-xs text-foreground-muted" title="Nessuna inserzione di questo voto: vale il prezzo non gradato">
                        {row.raw !== null ? `${euro.format(row.raw)}*` : "—"}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {owned.unpriced > 0 && (
            <p className="text-xs text-foreground-muted">* Nessuna inserzione di quel voto: conta il prezzo della carta non gradata.</p>
          )}
        </section>
      )}

      {cards.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="graded-market">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="graded-market" className="font-display text-lg font-semibold text-foreground">
              Mercato delle carte seguite
            </h2>
            {truncated > 0 && <p className="text-xs text-foreground-muted">Altre {truncated} carte non mostrate.</p>}
          </div>
          <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-border">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="bg-sunken text-xs text-foreground-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Carta</th>
                  <th className="px-3 py-2 text-right font-medium">Non gradata</th>
                  <th className="px-3 py-2 font-medium">Voto più alto in vendita</th>
                  <th className="px-3 py-2 font-medium">PSA 10 · 90 giorni</th>
                </tr>
              </thead>
              <tbody>
                {cards.map((row) => (
                  <tr key={row.cardId} className="border-t border-border align-middle">
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onOpenCard(row.cardId)}
                        className="flex items-center gap-2.5 text-left hover:underline"
                      >
                        <span className="card-radius relative aspect-[5/7] w-8 shrink-0 overflow-hidden bg-sunken">
                          <CardImage src={row.card?.image ?? null} name={row.card ? displayName(row.card) : row.cardId} sizes="2rem" />
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate font-medium text-foreground">{row.card ? displayName(row.card) : row.cardId}</span>
                          <span className="flex items-center gap-1.5 text-xs text-foreground-muted">
                            {row.card?.set.name}
                            {row.watched && <Eye className="h-3 w-3" aria-label="Seguita" />}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-foreground-secondary">
                      {row.raw !== null ? euro.format(row.raw) : "—"}
                    </td>
                    <td className="px-3 py-2">
                      {row.best.length === 0 ? (
                        <span className="text-xs text-foreground-muted">
                          {row.status === "unavailable" ? "eBay non raggiungibile" : "Nessuna gradata in vendita"}
                        </span>
                      ) : (
                        <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                          {row.best.map((b) => (
                            <span key={b.company} className="tabular-nums text-foreground-secondary">
                              <span className="font-medium text-foreground-muted">
                                {COMPANY_INFO[b.company].short} {gradeLabel(b.grade)}
                              </span>{" "}
                              <span className="font-semibold text-foreground">{euro.format(b.median)}</span>
                            </span>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {row.psa10Series.length >= 2 ? (
                        <span className="flex items-center gap-2">
                          <Sparkline points={row.psa10Series} label={`Andamento PSA 10 di ${row.card?.name ?? row.cardId}`} />
                          <span className="text-xs font-semibold tabular-nums text-foreground">
                            {euro.format(row.psa10Series[row.psa10Series.length - 1].median)}
                          </span>
                        </span>
                      ) : (
                        <span className="text-xs text-foreground-muted">Si costruisce giorno per giorno</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-foreground-muted">
            Prezzi richiesti nelle inserzioni eBay attive (non vendite concluse), mediana per società e voto. L&apos;andamento si salva una volta al giorno quando consulti una carta.{" "}
            <Link href="/collezione" className="text-accent-text hover:underline">
              Valore della collezione
            </Link>
          </p>
        </section>
      )}
    </div>
  );
}
