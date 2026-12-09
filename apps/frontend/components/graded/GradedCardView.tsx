"use client";

import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Eye, EyeOff, Search } from "lucide-react";
import { displayName, searchCatalogCards, type CardSearchResult } from "@/lib/catalog";
import { euro } from "@/lib/collection";
import {
  COMPANIES,
  GRADES_BY_COMPANY,
  COMPANY_INFO,
  fetchCardGraded,
  gradeLabel,
  setWatched,
  type CardGradedOverview,
  type GradingCompany,
} from "@/lib/graded";
import { CardImage } from "@/components/cards/CardImage";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Panel } from "@/components/ui/Panel";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { PriceLine } from "@/components/graded/charts";

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: CardGradedOverview };

export function GradedCardView({
  cardId,
  onSelectCard,
  onCheckCert,
}: {
  cardId: string;
  onSelectCard: (cardId: string) => void;
  onCheckCert: (company: GradingCompany) => void;
}) {
  const [state, setState] = useState<State>({ status: cardId ? "loading" : "idle" });
  const [watchBusy, setWatchBusy] = useState(false);

  useEffect(() => {
    if (!cardId) return;
    let cancelled = false;
    fetchCardGraded(cardId)
      .then((data) => !cancelled && setState({ status: "ready", data }))
      .catch((error: Error) => !cancelled && setState({ status: "error", message: error.message }));
    return () => {
      cancelled = true;
    };
  }, [cardId]);

  async function toggleWatch() {
    if (state.status !== "ready") return;
    setWatchBusy(true);
    try {
      const { watched } = await setWatched(cardId, !state.data.watched);
      setState({ status: "ready", data: { ...state.data, watched } });
    } finally {
      setWatchBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <CardPicker
        onSelect={(id) => {
          setState({ status: "loading" });
          onSelectCard(id);
        }}
      />

      {state.status === "idle" && (
        <p className="text-sm text-foreground-muted">
          Cerca una carta per vedere i prezzi delle sue gradate per società e voto, l&apos;andamento e la population nota.
        </p>
      )}
      {state.status === "loading" && cardId && (
        <div className="flex flex-col gap-4" role="status" aria-label="Caricamento">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      )}
      {state.status === "error" && <EmptyState tone="error" title="Carta non disponibile" description={state.message} />}
      {state.status === "ready" && (
        <CardOverview data={state.data} watchBusy={watchBusy} onToggleWatch={toggleWatch} onCheckCert={onCheckCert} />
      )}
    </div>
  );
}

function CardPicker({ onSelect }: { onSelect: (cardId: string) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let cancelled = false;
    const timeout = setTimeout(() => {
      setSearching(true);
      searchCatalogCards(q, { limit: 8, page: 1 })
        .then((page) => !cancelled && setResults(page.items ?? []))
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setSearching(false));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [query]);

  const visible = query.trim().length >= 2 ? results : [];

  return (
    <div className="relative max-w-xl">
      <Input
        type="search"
        aria-label="Cerca una carta"
        placeholder="Cerca una carta, es. Charizard 4/102…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        leading={<Search className="h-4 w-4" aria-hidden />}
      />
      {searching && <p className="mt-1 text-xs text-foreground-muted">Cerco…</p>}
      {visible.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-[var(--radius-md)] border border-border bg-surface p-1 shadow-lg">
          {visible.map((result) => (
            <li key={result.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(result.id);
                  setQuery("");
                  setResults([]);
                }}
                className="flex w-full items-center gap-3 rounded-[var(--radius-sm)] p-2 text-left hover:bg-surface-hover"
              >
                <span className="card-radius relative aspect-[5/7] w-9 shrink-0 overflow-hidden bg-sunken">
                  <CardImage src={result.image} name={result.name} sizes="2.25rem" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium text-foreground">{displayName(result)}</span>
                  {result.set && (
                    <span className="truncate text-xs text-foreground-muted">{displayName(result.set)}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CardOverview({
  data,
  watchBusy,
  onToggleWatch,
  onCheckCert,
}: {
  data: CardGradedOverview;
  watchBusy: boolean;
  onToggleWatch: () => void;
  onCheckCert: (company: GradingCompany) => void;
}) {
  const { card, prices, history, population } = data;
  const byCompany = COMPANIES.map((company) => ({
    company,
    groups: prices.groups.filter((g) => g.company === company),
  })).filter((entry) => entry.groups.length > 0);

  // Serie disponibili nello storico; di default quella con più giorni (a parità, il voto più alto in elenco).
  const seriesKeys = useMemo(() => {
    const counts = new Map<string, number>();
    for (const point of history) counts.set(`${point.company}|${point.grade}`, (counts.get(`${point.company}|${point.grade}`) ?? 0) + 1);
    const order = (key: string) => {
      const [company, grade] = key.split("|") as [GradingCompany, string];
      return COMPANIES.indexOf(company) * 100 + GRADES_BY_COMPANY[company].indexOf(grade);
    };
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || order(a[0]) - order(b[0])).map(([key]) => key);
  }, [history]);
  const [series, setSeries] = useState<string>("");
  const activeSeries = series && seriesKeys.includes(series) ? series : (seriesKeys[0] ?? "");
  const [seriesCompany, seriesGrade] = activeSeries.split("|") as [GradingCompany, string];
  const points = history.filter((p) => p.company === seriesCompany && p.grade === seriesGrade);

  return (
    <div className="flex flex-col gap-6">
      <Panel className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
        <span className="card-radius relative aspect-[5/7] w-24 shrink-0 self-center overflow-hidden bg-sunken shadow-card sm:self-auto">
          <CardImage src={card.image} name={displayName(card)} sizes="6rem" priority />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="font-display text-xl font-semibold text-foreground">{displayName(card)}</h2>
          <p className="text-sm text-foreground-muted">{displayName(card.set)}</p>
          <p className="text-sm text-foreground-secondary">
            Non gradata:{" "}
            <span className="font-semibold tabular-nums text-foreground">
              {prices.raw !== null ? euro.format(prices.raw) : "prezzo non disponibile"}
            </span>
            {prices.raw !== null && <span className="text-xs text-foreground-muted"> · tendenza Cardmarket</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:flex-col sm:items-end">
          <Button variant={data.watched ? "secondary" : "ember"} size="sm" onClick={onToggleWatch} disabled={watchBusy}>
            {data.watched ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            {data.watched ? "Non seguire più" : "Segui nella panoramica"}
          </Button>
          <Button href={prices.searchUrl} variant="ghost" size="sm" target="_blank" rel="noreferrer">
            <ExternalLink className="h-4 w-4" aria-hidden />
            Tutte su eBay
          </Button>
        </div>
      </Panel>

      <section className="flex flex-col gap-3" aria-labelledby="graded-prices">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h3 id="graded-prices" className="font-display text-lg font-semibold text-foreground">
            Prezzi per società e voto
          </h3>
          <p className="text-xs text-foreground-muted">
            {prices.listingsCount} inserzioni attive · aggiornato{" "}
            {new Date(prices.updatedAt).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
          </p>
        </div>
        {prices.status === "unavailable" && (
          <EmptyState title="eBay non raggiungibile" description="Riprova tra qualche minuto." />
        )}
        {prices.status === "empty" && (
          <EmptyState
            title="Nessuna gradata in vendita"
            description="Su eBay ora non ci sono inserzioni gradate riconoscibili di questa carta."
          />
        )}
        {byCompany.length > 0 && (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {byCompany.map(({ company, groups }) => (
              <Panel key={company} className="flex flex-col gap-2 p-3 sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-foreground">{COMPANY_INFO[company].name}</h4>
                  <span className="text-xs text-foreground-muted">
                    {groups.reduce((t, g) => t + g.count, 0)} inserzioni
                  </span>
                </div>
                <table className="w-full text-sm">
                  <thead className="text-xs text-foreground-muted">
                    <tr>
                      <th className="py-1 text-left font-medium">Voto</th>
                      <th className="py-1 text-right font-medium">Mediana</th>
                      <th className="py-1 text-right font-medium">Da – a</th>
                      {prices.raw !== null && <th className="py-1 text-right font-medium">× non gradata</th>}
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {groups.map((group) => (
                      <tr key={group.grade} className="border-t border-border">
                        <td className="py-1.5">
                          <a
                            href={group.listings[0]?.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-foreground hover:underline"
                            title={`La più economica: ${group.listings[0]?.title ?? ""}`}
                          >
                            {gradeLabel(group.grade)}
                          </a>
                          <span className="ml-1 text-xs text-foreground-muted">({group.count})</span>
                        </td>
                        <td className="py-1.5 text-right font-semibold text-foreground">{euro.format(group.median)}</td>
                        <td className="py-1.5 text-right text-xs text-foreground-muted">
                          {group.count > 1 ? `${euro.format(group.low)} – ${euro.format(group.high)}` : "—"}
                        </td>
                        {prices.raw !== null && (
                          <td className="py-1.5 text-right text-xs text-foreground-secondary">
                            ×{(group.median / prices.raw).toLocaleString("it-IT", { maximumFractionDigits: 1 })}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            ))}
          </div>
        )}
        <p className="text-xs text-foreground-muted">
          Prezzi richiesti nelle inserzioni eBay attive, non vendite concluse. Il voto apre l&apos;inserzione più economica.
        </p>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="graded-history">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h3 id="graded-history" className="font-display text-lg font-semibold text-foreground">
            Andamento
          </h3>
          {seriesKeys.length > 1 && (
            <div className="w-48">
              <Select label="Serie" srLabel compact value={activeSeries} onChange={(event) => setSeries(event.target.value)}>
                {seriesKeys.map((key) => {
                  const [company, grade] = key.split("|") as [GradingCompany, string];
                  return (
                    <option key={key} value={key}>
                      {COMPANY_INFO[company].short} {gradeLabel(grade)}
                    </option>
                  );
                })}
              </Select>
            </div>
          )}
        </div>
        {points.length >= 2 ? (
          <Panel className="p-4">
            <PriceLine points={points} label={`Mediana ${COMPANY_INFO[seriesCompany].short} ${gradeLabel(seriesGrade)}, ultimi 90 giorni`} />
          </Panel>
        ) : (
          <p className="text-sm text-foreground-muted">
            L&apos;andamento si costruisce un giorno alla volta: ogni giorno in cui la carta viene consultata (o è seguita
            e apri la panoramica) se ne salva la mediana. {points.length === 1 ? "Per ora c'è un solo giorno." : ""}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="graded-population">
        <h3 id="graded-population" className="font-display text-lg font-semibold text-foreground">
          Population
        </h3>
        {population.length > 0 ? (
          <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-border">
            <table className="w-full min-w-[28rem] text-left text-sm">
              <thead className="bg-sunken text-xs text-foreground-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Voto</th>
                  <th className="px-3 py-2 text-right font-medium">Population del voto</th>
                  <th className="px-3 py-2 text-right font-medium">Con voto più alto</th>
                  <th className="px-3 py-2 font-medium">Dal certificato</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {population.map((entry) => (
                  <tr key={`${entry.company}-${entry.grade}`} className="border-t border-border">
                    <td className="px-3 py-2">
                      <Badge tone="ember">
                        {COMPANY_INFO[entry.company].short} {entry.grade ? gradeLabel(entry.grade) : "?"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-foreground">
                      {entry.totalPopulation?.toLocaleString("it-IT") ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-right text-foreground-secondary">
                      {entry.populationHigher?.toLocaleString("it-IT") ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-xs text-foreground-muted">
                      {entry.certNumber} · {new Date(entry.fetchedAt).toLocaleDateString("it-IT")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-foreground-muted">
            Nessuna population nota per questa carta. Con PSA la ricaviamo da un certificato: verifica il numero di una
            PSA di questa carta e collegalo qui.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => onCheckCert("PSA")}>
            Verifica un certificato PSA
          </Button>
          {data.official.map((entry) => (
            <Button key={entry.company} href={entry.popUrl} variant="ghost" size="sm" target="_blank" rel="noreferrer">
              <ExternalLink className="h-4 w-4" aria-hidden />
              Pop report {COMPANY_INFO[entry.company].short}
            </Button>
          ))}
        </div>
        <p className="text-xs text-foreground-muted">
          Per BGS, CGC, CCC e GRAAD non esistono API pubbliche, e CCC e GRAAD non consentono di riutilizzare i loro dati:
          i pulsanti aprono i report ufficiali.
        </p>
      </section>
    </div>
  );
}
