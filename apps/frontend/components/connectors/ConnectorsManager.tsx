"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Copy, KeyRound, Plug } from "lucide-react";
import {
  READ_SCOPE,
  TOKEN_DAYS,
  WRITE_SCOPE,
  createPersonalToken,
  fetchMcpAccess,
  revokeMcpGrant,
  type McpAccess,
  type McpGrant,
} from "@/lib/connectors";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";

const dateFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric" });
const formatDate = (value: string | null) => (value ? dateFormat.format(new Date(value)) : null);

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      aria-label={label}
    >
      {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
      {copied ? "Copiato" : "Copia"}
    </Button>
  );
}

function GrantRow({ grant, onRevoke }: { grant: McpGrant; onRevoke: (grant: McpGrant) => void }) {
  const canWrite = grant.scopes.includes(WRITE_SCOPE);
  const used = formatDate(grant.lastUsedAt);
  const expires = formatDate(grant.expiresAt);
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-hover text-foreground-secondary">
        {grant.kind === "OAUTH" ? <Plug className="h-4 w-4" aria-hidden /> : <KeyRound className="h-4 w-4" aria-hidden />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate font-medium text-foreground">{grant.name}</span>
          <Badge tone={canWrite ? "warning" : "neutral"}>{canWrite ? "Lettura e modifica" : "Sola lettura"}</Badge>
        </span>
        <span className="text-xs text-foreground-muted">
          {used ? `Usato il ${used}` : "Mai usato"}
          {expires && ` · scade il ${expires}`}
        </span>
      </span>
      <Button size="sm" variant="ghost" className="text-danger-foreground" onClick={() => onRevoke(grant)}>
        Revoca
      </Button>
    </li>
  );
}

export function ConnectorsManager() {
  const [access, setAccess] = useState<McpAccess | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [permission, setPermission] = useState<"read" | "write">("read");
  const [days, setDays] = useState<number>(90);
  const [creating, setCreating] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchMcpAccess()
      .then(setAccess)
      .catch((err: Error) => setError(err.message));
  }, []);

  useEffect(load, [load]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const { token } = await createPersonalToken({
        name: name.trim() || "Token personale",
        scopes: permission === "write" ? [READ_SCOPE, WRITE_SCOPE] : [READ_SCOPE],
        expiresInDays: days,
      });
      setNewToken(token);
      setName("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile creare il token");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(grant: McpGrant) {
    const what = grant.kind === "OAUTH" ? `l'accesso di ${grant.name}` : `il token "${grant.name}"`;
    if (!window.confirm(`Revocare ${what}? Smetterà subito di funzionare.`)) return;
    try {
      await revokeMcpGrant(grant.id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile revocare l'accesso");
    }
  }

  if (!access && !error) {
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const connected = access?.grants.filter((g) => g.kind === "OAUTH") ?? [];
  const tokens = access?.grants.filter((g) => g.kind === "PERSONAL") ?? [];
  const listClass = "divide-y divide-border overflow-hidden rounded-[var(--radius-xl)] border border-border bg-surface";

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <p className="rounded-[var(--radius-md)] bg-danger-soft px-3 py-2 text-sm text-danger-foreground">{error}</p>
      )}

      {access && (
        <section aria-labelledby="mcp-url" className="flex flex-col gap-2">
          <h2 id="mcp-url" className="eyebrow px-1">
            Indirizzo del server MCP
          </h2>
          <div className="flex items-center gap-2 rounded-[var(--radius-xl)] border border-border bg-surface p-3">
            <code className="min-w-0 flex-1 truncate font-mono text-sm text-foreground">{access.serverUrl}</code>
            <CopyButton value={access.serverUrl} label="Copia l'indirizzo del server" />
          </div>
          <p className="px-1 text-xs text-foreground-muted">
            Claude: Impostazioni → Connettori → Aggiungi connettore personalizzato. ChatGPT: Impostazioni → App e
            connettori → Modalità sviluppatore → Crea. Incolla l&apos;indirizzo e accedi con Binder quando richiesto.
          </p>
        </section>
      )}

      <section aria-labelledby="mcp-connected" className="flex flex-col gap-2">
        <h2 id="mcp-connected" className="eyebrow px-1">
          App collegate
        </h2>
        {connected.length > 0 ? (
          <ul className={listClass}>
            {connected.map((grant) => (
              <GrantRow key={grant.id} grant={grant} onRevoke={handleRevoke} />
            ))}
          </ul>
        ) : (
          <p className="px-1 text-sm text-foreground-muted">Nessun connettore collegato.</p>
        )}
      </section>

      <section aria-labelledby="mcp-tokens" className="flex flex-col gap-2">
        <h2 id="mcp-tokens" className="eyebrow px-1">
          Token personali
        </h2>
        <p className="px-1 text-xs text-foreground-muted">
          Per i client che accettano un token (MCP Inspector, Claude Code, API): va nell&apos;intestazione
          Authorization: Bearer.
        </p>

        {newToken && (
          <div className="flex flex-col gap-2 rounded-[var(--radius-xl)] border border-warning/40 bg-warning-soft p-3">
            <p className="text-sm font-medium text-foreground">Copia il token adesso: non sarà più mostrato.</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">{newToken}</code>
              <CopyButton value={newToken} label="Copia il token" />
            </div>
            <Button size="sm" variant="ghost" className="self-start" onClick={() => setNewToken(null)}>
              Fatto
            </Button>
          </div>
        )}

        {tokens.length > 0 && (
          <ul className={listClass}>
            {tokens.map((grant) => (
              <GrantRow key={grant.id} grant={grant} onRevoke={handleRevoke} />
            ))}
          </ul>
        )}

        <form
          onSubmit={handleCreate}
          className="flex flex-col gap-3 rounded-[var(--radius-xl)] border border-border bg-surface p-4"
        >
          <Input
            label="Nome"
            placeholder="Es. MCP Inspector"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-foreground-secondary">Permessi</span>
              <SegmentedControl
                label="Permessi del token"
                value={permission}
                onChange={setPermission}
                options={[
                  { value: "read", label: "Sola lettura" },
                  { value: "write", label: "Lettura e modifica" },
                ]}
              />
            </div>
            <Select label="Durata" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {TOKEN_DAYS.map((d) => (
                <option key={d} value={d}>
                  {d === 365 ? "1 anno" : `${d} giorni`}
                </option>
              ))}
            </Select>
          </div>
          <Button type="submit" variant="primary" disabled={creating} className="self-start">
            {creating ? "Creazione…" : "Crea token"}
          </Button>
        </form>
      </section>
    </div>
  );
}
