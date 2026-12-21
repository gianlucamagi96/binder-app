/** Connettori MCP (Claude, ChatGPT...): consenso OAuth e gestione degli accessi. */

export type ScopeInfo = { scope: string; description: string };

export type AuthorizationRequest = {
  clientName: string;
  /** Dominio del client, se si è presentato con un metadata document. */
  clientHost: string | null;
  redirectHost: string;
  scopes: ScopeInfo[];
};

export type McpGrant = {
  id: string;
  kind: "PERSONAL" | "OAUTH";
  name: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
};

export type McpAccess = { serverUrl: string; scopes: ScopeInfo[]; grants: McpGrant[] };

export const READ_SCOPE = "binder:read";
export const WRITE_SCOPE = "binder:write";
export const TOKEN_DAYS = [30, 90, 365] as const;

async function json<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message ?? fallback);
  return data as T;
}

export async function fetchAuthorizationRequest(id: string): Promise<AuthorizationRequest> {
  const res = await fetch(`/api/oauth/requests/${encodeURIComponent(id)}`);
  return json(res, "Richiesta non trovata");
}

export async function decideAuthorization(
  id: string,
  approve: boolean,
  scopes?: string[],
): Promise<{ redirectUrl: string }> {
  const res = await fetch(`/api/oauth/requests/${encodeURIComponent(id)}/decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ approve, scopes }),
  });
  return json(res, "Impossibile completare l'autorizzazione");
}

export async function fetchMcpAccess(): Promise<McpAccess> {
  return json(await fetch("/api/mcp-access"), "Impossibile caricare i connettori");
}

export async function createPersonalToken(input: {
  name: string;
  scopes: string[];
  expiresInDays: number;
}): Promise<{ token: string; grant: McpGrant }> {
  const res = await fetch("/api/mcp-access/tokens", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return json(res, "Impossibile creare il token");
}

export async function revokeMcpGrant(id: string): Promise<void> {
  const res = await fetch(`/api/mcp-access/${encodeURIComponent(id)}`, { method: "DELETE" });
  await json(res, "Impossibile revocare l'accesso");
}
