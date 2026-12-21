"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import {
  WRITE_SCOPE,
  decideAuthorization,
  fetchAuthorizationRequest,
  type AuthorizationRequest,
} from "@/lib/connectors";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import { Skeleton } from "@/components/ui/Skeleton";

export function ConsentForm({ requestId }: { requestId: string | null }) {
  const { user } = useAuth();
  const [request, setRequest] = useState<AuthorizationRequest | null>(null);
  const [error, setError] = useState<string | null>(
    requestId ? null : "Link non valido: ricomincia il collegamento dal connettore.",
  );
  const [allowWrite, setAllowWrite] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!requestId) return;
    let cancelled = false;
    fetchAuthorizationRequest(requestId)
      .then((data) => {
        if (!cancelled) setRequest(data);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  async function decide(approve: boolean) {
    if (!requestId || !request) return;
    setSubmitting(true);
    setError(null);
    try {
      const scopes = request.scopes
        .map((s) => s.scope)
        .filter((scope) => allowWrite || scope !== WRITE_SCOPE);
      const { redirectUrl } = await decideAuthorization(requestId, approve, scopes);
      window.location.assign(redirectUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile completare l'autorizzazione");
      setSubmitting(false);
    }
  }

  const asksWrite = request?.scopes.some((s) => s.scope === WRITE_SCOPE) ?? false;

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:py-16">
      <div className="flex w-full max-w-md flex-col gap-6">
        <div className="flex flex-col gap-2 text-center sm:text-left">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
            Collega un connettore
          </h1>
          <p className="text-sm text-foreground-muted">
            {user ? `Accesso come ${user.username}.` : "Accesso al tuo account Binder."}
          </p>
        </div>

        <Panel elevated className="flex flex-col gap-5 p-5 sm:p-6">
          {!request && !error && (
            <div className="flex flex-col gap-3" aria-busy>
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
            </div>
          )}

          {request && (
            <>
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-hover text-foreground-secondary">
                  <ShieldCheck className="h-5 w-5" aria-hidden />
                </span>
                <p className="text-[15px] text-foreground">
                  <strong className="font-semibold">{request.clientName}</strong>
                  {request.clientHost && (
                    <span className="text-foreground-muted"> ({request.clientHost})</span>
                  )}{" "}
                  chiede di usare Binder a tuo nome. Dopo il consenso tornerai su{" "}
                  <strong className="font-medium">{request.redirectHost}</strong>.
                </p>
              </div>

              <fieldset className="flex flex-col gap-2">
                <legend className="eyebrow mb-1">Permessi</legend>
                {request.scopes.map(({ scope, description }) => {
                  const isWrite = scope === WRITE_SCOPE;
                  return (
                    <label
                      key={scope}
                      className="flex items-start gap-3 rounded-[var(--radius-md)] border border-border px-3 py-2.5 text-sm"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                        checked={isWrite ? allowWrite : true}
                        disabled={!isWrite || submitting}
                        onChange={(e) => setAllowWrite(e.target.checked)}
                      />
                      <span className="flex flex-col">
                        <span className="font-medium text-foreground">{description}</span>
                        <span className="font-mono text-xs text-foreground-muted">{scope}</span>
                      </span>
                    </label>
                  );
                })}
                {asksWrite && !allowWrite && (
                  <p className="text-xs text-foreground-muted">
                    Il connettore potrà solo leggere: non vedrà gli strumenti di modifica.
                  </p>
                )}
              </fieldset>

              <p className="text-xs text-foreground-muted">
                Il connettore non può gestire scambi, trattative o pagamenti. Puoi revocare l&apos;accesso
                quando vuoi da Profilo → Connettori AI.
              </p>
            </>
          )}

          {error && (
            <p className="rounded-[var(--radius-md)] bg-danger-soft px-3 py-2 text-sm text-danger-foreground">
              {error}
            </p>
          )}

          {request && (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" disabled={submitting} onClick={() => decide(false)}>
                Annulla
              </Button>
              <Button variant="ember" disabled={submitting} onClick={() => decide(true)}>
                {submitting ? "Un momento…" : "Autorizza"}
              </Button>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
