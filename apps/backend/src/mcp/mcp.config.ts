/**
 * Indirizzi e scope del server MCP. Il backend è insieme il server MCP
 * (risorsa protetta, su /mcp) e il suo Authorization Server OAuth: l'issuer è
 * l'URL pubblico del backend.
 */

export const MCP_SCOPES = {
  read: 'binder:read',
  write: 'binder:write',
} as const;

export const SUPPORTED_SCOPES: string[] = [MCP_SCOPES.read, MCP_SCOPES.write];

export const SCOPE_DESCRIPTIONS: Record<string, string> = {
  [MCP_SCOPES.read]: 'Leggere binder, wishlist, collezione e catalogo',
  [MCP_SCOPES.write]: 'Creare binder, mettere, modificare, spostare o togliere carte e aggiornare le wishlist',
};

/** binder:write comprende binder:read. */
export function grantedScopes(scopes: string[]): Set<string> {
  const set = new Set(scopes);
  if (set.has(MCP_SCOPES.write)) set.add(MCP_SCOPES.read);
  return set;
}

const trimSlash = (url: string) => url.replace(/\/+$/, '');

/** URL pubblico del backend (es. https://binder-app-production.up.railway.app). */
export function publicApiUrl(): string {
  return trimSlash(process.env.PUBLIC_API_URL ?? `http://localhost:${process.env.PORT ?? 3001}`);
}

/** Identificatore della risorsa (RFC 8707) e indirizzo del server MCP. */
export function mcpResourceUrl(): string {
  return `${publicApiUrl()}/mcp`;
}

export function frontendUrl(): string {
  return trimSlash(process.env.FRONTEND_URL ?? 'http://localhost:3000');
}

/**
 * Origini da cui un browser può chiamare /mcp: l'app, Claude, ChatGPT e il
 * localhost (MCP Inspector). Altre con MCP_ALLOWED_ORIGINS (hostname separati
 * da virgola). Le richieste senza Origin (server-to-server) passano sempre.
 */
export function allowedOriginHostnames(): string[] {
  const hosts = new Set(['localhost', '127.0.0.1', '[::1]', 'claude.ai', 'claude.com', 'chatgpt.com']);
  try {
    hosts.add(new URL(frontendUrl()).hostname);
  } catch {
    // FRONTEND_URL non valido: resta la lista base.
  }
  for (const host of (process.env.MCP_ALLOWED_ORIGINS ?? '').split(',')) {
    if (host.trim()) hosts.add(host.trim().toLowerCase());
  }
  return [...hosts];
}

/** Stessa risorsa, a meno di una barra finale. */
export function isOwnResource(resource: string): boolean {
  const normalized = trimSlash(resource.split('#')[0]);
  return normalized === mcpResourceUrl() || normalized === publicApiUrl();
}
