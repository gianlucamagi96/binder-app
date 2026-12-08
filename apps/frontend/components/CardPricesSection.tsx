"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ExternalLink, Tag } from "lucide-react";
import { fetchCardPrices, type CardPrices, type PriceFilters } from "@/lib/prices";
import { LANGUAGE_OPTIONS, VARIANT_OPTIONS } from "@/lib/card-attributes";
import { Select } from "@/components/ui/Select";
import { dollar, euro } from "@/lib/collection";

const VARIANT_LABELS: Record<string, string> = {
  normal: "Normale",
  holofoil: "Holo",
  "reverse-holofoil": "Reverse holo",
  "1st-edition": "Prima edizione",
  "1st-edition-holofoil": "Prima edizione holo",
  unlimited: "Unlimited",
  "unlimited-holofoil": "Unlimited holo",
};

const money = (format: Intl.NumberFormat, value: number | null) =>
  value === null ? "—" : format.format(value);

const updated = (value: string | null) =>
  value ? `Aggiornato il ${new Date(value).toLocaleDateString("it-IT")}` : null;

function Source({ title, note, children }: { title: string; note?: string | null; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h4 className="text-[13px] font-semibold text-foreground">{title}</h4>
        {note && <p className="text-[11px] text-foreground-muted">{note}</p>}
      </div>
      {children}
    </div>
  );
}

function Figure({
  label,
  value,
  primary = false,
}: {
  label: string;
  value: string;
  primary?: boolean;
}) {
  return (
    <div
      className={
        primary
          ? "col-span-2 flex flex-col gap-0.5 rounded-[var(--radius-md)] border border-ember/20 bg-ember-soft px-3 py-2 sm:col-span-1"
          : "flex flex-col gap-0.5 px-0.5 py-2"
      }
    >
      <dt className="text-[11px] text-foreground-muted">{label}</dt>
      <dd
        className={
          primary
            ? "text-lg font-semibold tabular-nums text-ember"
            : "text-sm font-medium tabular-nums text-foreground"
        }
      >
        {value}
      </dd>
    </div>
  );
}

const Missing = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-foreground-muted">{children}</p>
);

type State = { key: string; prices?: CardPrices; error?: string };

const FILTERS = [
  { key: "language", label: "Lingua", all: "Tutte le lingue", options: LANGUAGE_OPTIONS },
  { key: "variant", label: "Variante", all: "Tutte le varianti", options: VARIANT_OPTIONS },
] as const;

export function CardPricesSection({
  cardId,
  filters,
  onFiltersChange,
  edition = null,
}: {
  cardId: string;
  filters: PriceFilters;
  onFiltersChange: (filters: PriceFilters) => void;
  /**
   * Carta del catalogo giapponese o cinese ("giapponese", "cinese"): i prezzi
   * sono già quelli di quell'edizione.
   */
  edition?: string | null;
}) {
  // Per le carte giapponesi e cinesi la lingua non è un filtro: il backend
  // cerca solo inserzioni in quella lingua e Cardmarket quota quel prodotto.
  const language = edition ? "" : filters.language;
  const { variant } = filters;
  const visibleFilters = edition ? FILTERS.filter((filter) => filter.key !== "language") : FILTERS;
  const key = `${cardId}:${language}:${variant}`;
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchCardPrices(cardId, { language, variant })
      .then((prices) => {
        if (!cancelled) setState({ key, prices });
      })
      .catch((err) => {
        if (!cancelled) {
          setState({
            key,
            error: err instanceof Error ? err.message : "Impossibile caricare i prezzi",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [cardId, language, variant, key]);

  // Una risposta per un'altra carta o altri filtri non va mostrata.
  const current = state?.key === key ? state : null;
  const prices = current?.prices;

  return (
    <section
      aria-labelledby="card-prices-title"
      className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-border bg-sunken/60 p-4"
    >
      <div className="flex items-center gap-2">
        <Tag className="h-4 w-4 text-foreground-muted" aria-hidden />
        <h3 id="card-prices-title" className="text-sm font-semibold text-foreground">
          Mercato
        </h3>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {visibleFilters.map((filter) => (
          <Select
            key={filter.key}
            label={filter.label}
            id={`price-${filter.key}`}
            value={filters[filter.key]}
            onChange={(event) => onFiltersChange({ ...filters, [filter.key]: event.target.value })}
          >
            {filter.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.value ? option.label : filter.all}
              </option>
            ))}
          </Select>
        ))}
      </div>

      {!current && (
        <div className="flex flex-col gap-2" role="status" aria-label="Caricamento prezzi">
          <div className="skeleton-shimmer h-14 rounded-[var(--radius-md)]" />
          <div className="skeleton-shimmer h-4 w-2/3 rounded-[var(--radius-sm)]" />
        </div>
      )}
      {current?.error && (
        <p className="rounded-[var(--radius-md)] bg-danger-soft px-3 py-2 text-sm text-danger-foreground">
          {current.error}
        </p>
      )}

      {prices && (
        <>
          <Source
            title={variant === "reverse" ? "Cardmarket · reverse" : "Cardmarket"}
            note={[
              edition ? `Edizione ${edition}` : language && "Tutte le lingue",
              updated(prices.cardmarket?.updatedAt ?? null),
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            {prices.cardmarket ? (
              <dl className="grid grid-cols-2 gap-x-3 sm:grid-cols-4">
                <Figure primary label="Tendenza" value={money(euro, prices.cardmarket.trend)} />
                <Figure label="Minimo" value={money(euro, prices.cardmarket.low)} />
                <Figure label="Media 7 giorni" value={money(euro, prices.cardmarket.avg7)} />
                <Figure label="Media 30 giorni" value={money(euro, prices.cardmarket.avg30)} />
              </dl>
            ) : (
              <Missing>Nessun prezzo disponibile.</Missing>
            )}
          </Source>

          <Source
            title="TCGplayer"
            note={[language && "Mercato USA, non filtrato per lingua", updated(prices.tcgplayer?.updatedAt ?? null)]
              .filter(Boolean)
              .join(" · ")}
          >
            {prices.tcgplayer ? (
              <ul className="flex flex-col gap-1">
                {prices.tcgplayer.variants.map((v) => (
                  <li
                    key={v.variant}
                    className="flex justify-between gap-3 border-b border-border/60 py-1.5 text-sm last:border-b-0"
                  >
                    <span className="text-foreground-secondary">
                      {VARIANT_LABELS[v.variant] ?? v.variant}
                    </span>
                    <span className="font-medium tabular-nums text-foreground">
                      {money(dollar, v.market ?? v.low)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Missing>
                {edition
                  ? `TCGplayer non quota le carte in edizione ${edition}.`
                  : "Nessun prezzo disponibile."}
              </Missing>
            )}
          </Source>

          <Source title="eBay · in vendita ora" note="Prezzi richiesti, spedizione esclusa">
            {prices.ebay.active ? (
              <>
                <dl className="grid grid-cols-3 gap-x-3">
                  <Figure label="Mediana" value={euro.format(prices.ebay.active.median)} />
                  <Figure
                    label="Fascia"
                    value={`${euro.format(prices.ebay.active.low)} – ${euro.format(prices.ebay.active.high)}`}
                  />
                  <Figure label="Inserzioni" value={String(prices.ebay.active.count)} />
                </dl>
                <p className="text-[11px] text-foreground-muted">
                  Le più economiche. La condizione può differire
                  {edition
                    ? `; solo titoli che dichiarano una carta ${edition}.`
                    : language
                      ? "; solo titoli che dichiarano la lingua scelta."
                      : ", come lingua e variante."}
                </p>
                <ul className="flex flex-col divide-y divide-border/60">
                  {prices.ebay.active.listings.map((listing) => (
                    <li key={listing.url}>
                      <a
                        href={listing.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-10 items-center justify-between gap-3 text-sm transition-colors hover:text-foreground"
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5 text-foreground-secondary">
                          <span className="truncate">{listing.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0 opacity-60" aria-hidden />
                        </span>
                        <span className="shrink-0 font-medium tabular-nums text-foreground">
                          {euro.format(listing.price)}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <Missing>
                {prices.ebay.status === "empty"
                  ? "Nessuna inserzione adatta trovata."
                  : "eBay non è disponibile al momento."}
              </Missing>
            )}
            <a
              href={prices.ebay.soldSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-accent-text hover:underline"
            >
              Vedi venduti su eBay
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          </Source>
        </>
      )}
    </section>
  );
}
