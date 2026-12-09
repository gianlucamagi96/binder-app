"use client";

import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, ShieldCheck } from "lucide-react";
import { displayName } from "@/lib/catalog";
import {
  CERT_PATTERN,
  COMPANIES,
  COMPANY_INFO,
  gradeLabel,
  linkCertToCard,
  lookupCert,
  type CertLookup,
  type GradingCompany,
} from "@/lib/graded";
import { CardImage } from "@/components/cards/CardImage";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Panel } from "@/components/ui/Panel";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StatTile } from "@/components/ui/StatTile";

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; result: CertLookup };

export function CertLookupView({
  initialCompany,
  initialCert,
  onSearch,
  onOpenCard,
}: {
  initialCompany: GradingCompany;
  initialCert: string;
  onSearch: (company: GradingCompany, cert: string) => void;
  onOpenCard: (cardId: string) => void;
}) {
  const [company, setCompany] = useState<GradingCompany>(initialCompany);
  const [cert, setCert] = useState(initialCert);
  const [state, setState] = useState<State>({ status: initialCert ? "loading" : "idle" });
  const [formError, setFormError] = useState<string | null>(null);

  // La pagina rimonta la vista a ogni nuova ricerca (key sui parametri):
  // qui basta leggere il certificato iniziale.
  useEffect(() => {
    if (!initialCert) return;
    let cancelled = false;
    lookupCert(initialCompany, initialCert)
      .then((result) => !cancelled && setState({ status: "ready", result }))
      .catch((error: Error) => !cancelled && setState({ status: "error", message: error.message }));
    return () => {
      cancelled = true;
    };
  }, [initialCompany, initialCert]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = cert.trim();
    if (!CERT_PATTERN.test(value)) {
      setFormError("Scrivi il numero del certificato: solo cifre e lettere, almeno 4.");
      return;
    }
    setFormError(null);
    setState({ status: "loading" });
    if (company === initialCompany && value === initialCert) {
      // Stessi parametri: l'indirizzo non cambia, quindi ricerco qui.
      lookupCert(company, value)
        .then((result) => setState({ status: "ready", result }))
        .catch((error: Error) => setState({ status: "error", message: error.message }));
      return;
    }
    onSearch(company, value);
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={submit} className="flex max-w-2xl flex-col gap-3">
        <SegmentedControl
          label="Società di gradazione"
          value={company}
          onChange={(next) => {
            setCompany(next);
            setFormError(null);
          }}
          options={COMPANIES.map((c) => ({ value: c, label: COMPANY_INFO[c].short }))}
          className="self-start overflow-x-auto"
        />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Input
              label={`Numero di certificato ${COMPANY_INFO[company].short}`}
              inputMode="text"
              autoComplete="off"
              placeholder={COMPANY_INFO[company].certDigits}
              value={cert}
              onChange={(event) => setCert(event.target.value)}
              className="font-mono"
              hint={formError ?? undefined}
              aria-invalid={formError ? true : undefined}
            />
          </div>
          <Button type="submit" variant="ember" disabled={state.status === "loading"}>
            <ShieldCheck className="h-4 w-4" aria-hidden />
            {state.status === "loading" ? "Verifico…" : "Verifica"}
          </Button>
        </div>
        {company !== "PSA" && (
          <p className="text-xs text-foreground-muted">
            {COMPANY_INFO[company].name} non ha un servizio pubblico per le app: apriremo la sua pagina di verifica ufficiale
            con il numero già copiato, da incollare.
          </p>
        )}
      </form>

      {state.status === "error" && (
        <p role="alert" className="rounded-[var(--radius-md)] bg-danger-soft px-3 py-2 text-sm text-danger-foreground">
          {state.message}
        </p>
      )}
      {state.status === "ready" && <CertResult key={`${state.result.company}-${state.result.certNumber}`} result={state.result} onOpenCard={onOpenCard} />}
    </div>
  );
}

function OfficialButton({ result }: { result: CertLookup }) {
  const [copied, setCopied] = useState(false);
  const { official, certNumber } = result;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        href={official.certUrl}
        target="_blank"
        rel="noreferrer"
        variant="secondary"
        onClick={() => {
          if (!official.certPrefilled) {
            navigator.clipboard?.writeText(certNumber).then(() => setCopied(true)).catch(() => undefined);
          }
        }}
      >
        <ExternalLink className="h-4 w-4" aria-hidden />
        Apri la verifica ufficiale {COMPANY_INFO[result.company].short}
      </Button>
      {!official.certPrefilled && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigator.clipboard?.writeText(certNumber).then(() => setCopied(true)).catch(() => undefined)}
        >
          {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          {copied ? "Numero copiato" : "Copia il numero"}
        </Button>
      )}
    </div>
  );
}

function CertResult({ result, onOpenCard }: { result: CertLookup; onOpenCard: (cardId: string) => void }) {
  const [linked, setLinked] = useState(result.status === "ok" ? result.card : null);
  const [linking, setLinking] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  if (result.status !== "ok") {
    const text = {
      external: `Verifica il certificato ${result.certNumber} sul sito di ${result.official.name}.`,
      not_configured:
        "La lettura automatica dei certificati PSA non è ancora attiva: serve il token dell'API PSA nel backend (PSA_API_TOKEN). Intanto puoi verificarlo sul sito PSA.",
      not_found: `PSA non trova il certificato ${result.certNumber}: controlla il numero sull'etichetta.`,
      unavailable: "Il servizio PSA non risponde ora. Riprova tra qualche minuto, o verifica sul sito PSA.",
    }[result.status];
    return (
      <Panel className="flex max-w-2xl flex-col gap-3 p-4 sm:p-5">
        <p className="text-sm text-foreground-secondary">{text}</p>
        <OfficialButton result={result} />
      </Panel>
    );
  }

  const details = result.details;
  const total = result.totalPopulation;
  const higher = result.populationHigher;

  async function link(cardId: string) {
    setLinking(cardId);
    setLinkError(null);
    try {
      const { card } = await linkCertToCard(result.company, result.certNumber, cardId);
      setLinked(card);
    } catch (error) {
      setLinkError(error instanceof Error ? error.message : "Collegamento non riuscito");
    } finally {
      setLinking(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="eyebrow">Certificato PSA {result.certNumber}</p>
            <h2 className="font-display text-xl font-semibold text-foreground">
              {details?.subject ?? "Carta certificata"}
            </h2>
            <p className="text-sm text-foreground-muted">
              {[details?.year, details?.brand, details?.cardNumber && `#${details.cardNumber}`, details?.variety]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {result.grade && (
            <Badge tone="ember" className="text-sm">
              PSA {gradeLabel(result.grade)}
              {details?.gradeDescription && details.gradeDescription !== result.grade ? ` · ${details.gradeDescription}` : ""}
            </Badge>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <StatTile label="Population di questo voto" value={total?.toLocaleString("it-IT") ?? "—"} hint="Copie con lo stesso voto PSA" />
          <StatTile label="Con voto più alto" value={higher?.toLocaleString("it-IT") ?? "—"} hint="Copie PSA della stessa carta" />
          <StatTile
            label="Posizione"
            value={total !== null && higher !== null ? (higher === 0 ? "Al vertice" : `Dietro a ${higher.toLocaleString("it-IT")}`) : "—"}
            hint={`Dati PSA del ${new Date(result.fetchedAt).toLocaleDateString("it-IT")}`}
          />
        </dl>
        <OfficialButton result={result} />
      </Panel>

      <Panel className="flex flex-col gap-3 p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-foreground">Carta del catalogo</h3>
        {linked ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="card-radius relative aspect-[5/7] w-12 shrink-0 overflow-hidden bg-sunken">
              <CardImage src={linked.image} name={displayName(linked)} sizes="3rem" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-semibold text-foreground">{displayName(linked)}</span>
              <span className="truncate text-xs text-foreground-muted">{displayName(linked.set)}</span>
            </span>
            <Button variant="ember" size="sm" onClick={() => onOpenCard(linked.id)}>
              Prezzi e population della carta
            </Button>
          </div>
        ) : (
          <>
            <p className="text-xs text-foreground-muted">
              Collega il certificato alla carta giusta: la sua population comparirà nella scheda della carta.
            </p>
            {result.suggestions.length > 0 ? (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {result.suggestions.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => void link(s.id)}
                      disabled={linking !== null}
                      className="flex w-full flex-col gap-1.5 rounded-[var(--radius-md)] border border-border p-2 text-left transition-colors hover:bg-surface-hover disabled:opacity-60"
                    >
                      <span className="card-radius relative aspect-[5/7] w-full overflow-hidden bg-sunken">
                        <CardImage src={s.image} name={s.name} sizes="8rem" />
                      </span>
                      <span className="truncate text-xs font-medium text-foreground">{s.name}</span>
                      <span className="truncate text-[11px] text-foreground-muted">
                        {s.set?.name}
                        {s.localId ? ` · ${s.localId}` : ""}
                      </span>
                      <span className="text-[11px] font-medium text-accent-text">
                        {linking === s.id ? "Collego…" : "È questa"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-foreground-muted">Nessuna carta del catalogo riconosciuta da soggetto e numero.</p>
            )}
            {linkError && <p className="text-sm text-danger-foreground">{linkError}</p>}
          </>
        )}
      </Panel>
    </div>
  );
}
