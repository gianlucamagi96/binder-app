import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import { OAuthError, OAuthErrorCode } from '@modelcontextprotocol/server';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { fetchClientMetadata, isMetadataDocumentClientId } from './client-metadata';
import { McpGrantsService, type OAuthTokenResponse } from './mcp-grants.service';
import {
  SCOPE_DESCRIPTIONS,
  SUPPORTED_SCOPES,
  frontendUrl,
  isOwnResource,
  mcpResourceUrl,
  publicApiUrl,
} from './mcp.config';

const PENDING_TTL_SECONDS = 15 * 60;
const CODE_TTL_SECONDS = 5 * 60;
const METADATA_DOCUMENT_TTL_SECONDS = 60 * 60;
const AUTH_METHODS = ['none', 'client_secret_post', 'client_secret_basic'] as const;
const PKCE_VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

type OAuthClient = {
  id: string;
  name: string;
  redirectUris: string[];
  authMethod: string;
  secretHash: string | null;
};

/** Richiesta di autorizzazione in attesa del consenso dell'utente. */
type PendingAuthorization = {
  clientId: string;
  clientName: string;
  redirectUri: string;
  state?: string;
  codeChallenge: string;
  scopes: string[];
};

type AuthorizationCode = PendingAuthorization & { userId: string };

type Params = Record<string, unknown>;

const sha256 = (value: string) => createHash('sha256').update(value).digest();
const hex = (value: string) => sha256(value).toString('hex');
const text = (params: Params, key: string) =>
  typeof params[key] === 'string' ? (params[key] as string) : undefined;

/** Esito di /oauth/authorize: un redirect, oppure un errore da mostrare senza redirect. */
export type AuthorizeOutcome =
  | { redirect: string }
  | { error: { error: string; error_description: string } };

/**
 * Authorization Server OAuth 2.1 dei connettori MCP. Il login e il consenso
 * sono quelli dell'app: /oauth/authorize manda l'utente su /connetti del
 * frontend, che dopo il login chiama decide().
 */
@Injectable()
export class OAuthService {
  private readonly logger = new Logger(OAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly grants: McpGrantsService,
  ) {}

  /** RFC 8414. */
  authorizationServerMetadata() {
    const issuer = publicApiUrl();
    return {
      issuer,
      authorization_endpoint: `${issuer}/oauth/authorize`,
      token_endpoint: `${issuer}/oauth/token`,
      registration_endpoint: `${issuer}/oauth/register`,
      revocation_endpoint: `${issuer}/oauth/revoke`,
      scopes_supported: SUPPORTED_SCOPES,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: [...AUTH_METHODS],
      revocation_endpoint_auth_methods_supported: [...AUTH_METHODS],
      code_challenge_methods_supported: ['S256'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
      service_documentation: `${frontendUrl()}/profilo`,
    };
  }

  /** RFC 9728. */
  protectedResourceMetadata() {
    return {
      resource: mcpResourceUrl(),
      authorization_servers: [publicApiUrl()],
      scopes_supported: SUPPORTED_SCOPES,
      bearer_methods_supported: ['header'],
      resource_name: 'Binder',
      resource_documentation: `${frontendUrl()}/profilo`,
    };
  }

  /** Registrazione dinamica (RFC 7591), per i client che non usano un metadata document. */
  async register(body: Params) {
    const redirectUris = Array.isArray(body.redirect_uris)
      ? body.redirect_uris.filter((uri): uri is string => typeof uri === 'string')
      : [];
    if (redirectUris.length === 0 || redirectUris.length > 10) {
      throw new OAuthError(OAuthErrorCode.InvalidRedirectUri, 'Servono da 1 a 10 redirect_uris');
    }
    const invalid = redirectUris.find((uri) => !isAcceptableRedirectUri(uri));
    if (invalid) {
      throw new OAuthError(OAuthErrorCode.InvalidRedirectUri, `redirect_uri non accettato: ${invalid}`);
    }
    const authMethod = text(body, 'token_endpoint_auth_method') ?? 'none';
    if (!(AUTH_METHODS as readonly string[]).includes(authMethod)) {
      throw new OAuthError(
        OAuthErrorCode.InvalidClientMetadata,
        `token_endpoint_auth_method non supportato: ${authMethod}`,
      );
    }
    const grantTypes = Array.isArray(body.grant_types) ? body.grant_types : ['authorization_code'];
    if (grantTypes.some((type) => type !== 'authorization_code' && type !== 'refresh_token')) {
      throw new OAuthError(OAuthErrorCode.InvalidClientMetadata, 'grant_types non supportati');
    }
    const responseTypes = Array.isArray(body.response_types) ? body.response_types : ['code'];
    if (responseTypes.some((type) => type !== 'code')) {
      throw new OAuthError(OAuthErrorCode.InvalidClientMetadata, 'response_types non supportati');
    }

    const name = (text(body, 'client_name')?.trim() || 'Client MCP').slice(0, 100);
    const secret = authMethod === 'none' ? null : randomBytes(32).toString('base64url');
    const client = await this.prisma.mcpClient.create({
      data: {
        id: `bnd_client_${randomUUID()}`,
        name,
        redirectUris,
        authMethod,
        secretHash: secret ? hex(secret) : null,
      },
    });
    this.logger.log(`Client OAuth registrato: ${client.id} (${name})`);
    return {
      client_id: client.id,
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
      ...(secret && { client_secret: secret, client_secret_expires_at: 0 }),
      client_name: name,
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: authMethod,
      scope: SUPPORTED_SCOPES.join(' '),
    };
  }

  /**
   * GET /oauth/authorize. Se client o redirect_uri non sono validi l'errore si
   * mostra all'utente (mai redirect verso un indirizzo non verificato); gli
   * altri errori tornano al client con il redirect.
   */
  async startAuthorization(query: Params): Promise<AuthorizeOutcome> {
    const clientId = text(query, 'client_id');
    const client = clientId ? await this.getClient(clientId).catch(() => null) : null;
    if (!client) {
      return { error: { error: 'invalid_client', error_description: 'Client sconosciuto' } };
    }
    const redirectUri = this.matchRedirectUri(client, text(query, 'redirect_uri'));
    if (!redirectUri) {
      return {
        error: { error: 'invalid_request', error_description: 'redirect_uri non registrato per questo client' },
      };
    }

    const state = text(query, 'state');
    const fail = (error: string, description: string) => ({
      redirect: this.redirectWith(redirectUri, { error, error_description: description, state }),
    });

    if (text(query, 'response_type') !== 'code') {
      return fail('unsupported_response_type', 'Solo response_type=code');
    }
    const codeChallenge = text(query, 'code_challenge');
    if (!codeChallenge || text(query, 'code_challenge_method') !== 'S256') {
      return fail('invalid_request', 'PKCE obbligatorio con code_challenge_method=S256');
    }
    const resource = text(query, 'resource');
    if (resource && !isOwnResource(resource)) {
      return fail('invalid_target', `Questa autorizzazione vale solo per ${mcpResourceUrl()}`);
    }
    const requested = (text(query, 'scope') ?? '').split(' ').filter(Boolean);
    const unknown = requested.filter((scope) => !SUPPORTED_SCOPES.includes(scope));
    if (unknown.length > 0) {
      return fail('invalid_scope', `Scope sconosciuti: ${unknown.join(', ')}`);
    }

    const requestId = randomBytes(24).toString('base64url');
    const pending: PendingAuthorization = {
      clientId: client.id,
      clientName: client.name,
      redirectUri,
      state,
      codeChallenge,
      scopes: requested.length > 0 ? requested : SUPPORTED_SCOPES,
    };
    await this.redis.setJSON(this.pendingKey(requestId), pending, PENDING_TTL_SECONDS);
    return { redirect: `${frontendUrl()}/connetti?request=${encodeURIComponent(requestId)}` };
  }

  /** Dati per la pagina di consenso. */
  async describeRequest(requestId: string) {
    const pending = await this.redis.getJSON<PendingAuthorization>(this.pendingKey(requestId));
    if (!pending) throw new NotFoundException('Richiesta scaduta o già usata: ricomincia dal connettore');
    return {
      clientName: pending.clientName,
      clientHost: isMetadataDocumentClientId(pending.clientId)
        ? new URL(pending.clientId).hostname
        : null,
      redirectHost: new URL(pending.redirectUri).host,
      scopes: pending.scopes.map((scope) => ({ scope, description: SCOPE_DESCRIPTIONS[scope] })),
    };
  }

  /** Consenso dell'utente: restituisce l'indirizzo a cui rimandare il browser. */
  async decide(userId: string, requestId: string, approve: boolean, scopes?: string[]) {
    const pending = await this.redis.takeJSON<PendingAuthorization>(this.pendingKey(requestId));
    if (!pending) throw new NotFoundException('Richiesta scaduta o già usata: ricomincia dal connettore');
    const iss = publicApiUrl();
    if (!approve) {
      return {
        redirectUrl: this.redirectWith(pending.redirectUri, {
          error: 'access_denied',
          error_description: "L'utente ha negato l'accesso",
          state: pending.state,
        }),
      };
    }
    const granted = scopes ? pending.scopes.filter((scope) => scopes.includes(scope)) : pending.scopes;
    if (granted.length === 0) {
      return {
        redirectUrl: this.redirectWith(pending.redirectUri, {
          error: 'access_denied',
          error_description: 'Nessun permesso concesso',
          state: pending.state,
        }),
      };
    }
    const code = randomBytes(32).toString('base64url');
    const stored: AuthorizationCode = { ...pending, scopes: granted, userId };
    await this.redis.setJSON(this.codeKey(code), stored, CODE_TTL_SECONDS);
    this.logger.log(`Accesso MCP concesso: utente ${userId}, client ${pending.clientId} (${granted.join(' ')})`);
    return {
      redirectUrl: this.redirectWith(pending.redirectUri, { code, state: pending.state, iss }),
    };
  }

  /** POST /oauth/token. */
  async token(body: Params, authorization?: string): Promise<OAuthTokenResponse> {
    const client = await this.authenticateClient(body, authorization);
    const grantType = text(body, 'grant_type');
    const resource = text(body, 'resource');
    if (resource && !isOwnResource(resource)) {
      throw new OAuthError(OAuthErrorCode.InvalidTarget, `Risorsa sconosciuta: ${resource}`);
    }

    if (grantType === 'authorization_code') {
      const code = text(body, 'code');
      const verifier = text(body, 'code_verifier');
      if (!code || !verifier) {
        throw new OAuthError(OAuthErrorCode.InvalidRequest, 'Servono code e code_verifier');
      }
      const stored = await this.redis.takeJSON<AuthorizationCode>(this.codeKey(code));
      if (!stored || stored.clientId !== client.id) {
        throw new OAuthError(OAuthErrorCode.InvalidGrant, 'Codice non valido, scaduto o già usato');
      }
      const redirectUri = text(body, 'redirect_uri');
      if (redirectUri !== undefined && redirectUri !== stored.redirectUri) {
        throw new OAuthError(OAuthErrorCode.InvalidGrant, 'redirect_uri diverso da quello della richiesta');
      }
      if (!PKCE_VERIFIER.test(verifier) || sha256(verifier).toString('base64url') !== stored.codeChallenge) {
        throw new OAuthError(OAuthErrorCode.InvalidGrant, 'code_verifier non valido');
      }
      return this.grants.issueOAuthTokens(stored.userId, client, stored.scopes);
    }

    if (grantType === 'refresh_token') {
      const refreshToken = text(body, 'refresh_token');
      if (!refreshToken) throw new OAuthError(OAuthErrorCode.InvalidRequest, 'Serve refresh_token');
      const tokens = await this.grants.refresh(refreshToken, client.id, text(body, 'scope'));
      if (!tokens) {
        throw new OAuthError(OAuthErrorCode.InvalidGrant, 'Refresh token non valido, scaduto o revocato');
      }
      return tokens;
    }

    throw new OAuthError(OAuthErrorCode.UnsupportedGrantType, 'grant_type non supportato');
  }

  /** POST /oauth/revoke (RFC 7009): risponde sempre 200, anche per token sconosciuti. */
  async revoke(body: Params, authorization?: string) {
    await this.authenticateClient(body, authorization);
    const token = text(body, 'token');
    if (token) await this.grants.revokeToken(token);
  }

  private async getClient(clientId: string): Promise<OAuthClient | null> {
    if (isMetadataDocumentClientId(clientId)) {
      const key = `mcp:oauth:cimd:${hex(clientId)}`;
      const cached = await this.redis.getJSON<OAuthClient>(key);
      if (cached) return cached;
      const metadata = await fetchClientMetadata(clientId).catch((error) => {
        this.logger.warn(`Metadata document del client non valido (${clientId}): ${String(error)}`);
        throw error;
      });
      const client: OAuthClient = { id: clientId, ...metadata, authMethod: 'none', secretHash: null };
      await this.redis.setJSON(key, client, METADATA_DOCUMENT_TTL_SECONDS);
      return client;
    }
    return this.prisma.mcpClient.findUnique({ where: { id: clientId } });
  }

  private async authenticateClient(body: Params, authorization?: string): Promise<OAuthClient> {
    let clientId = text(body, 'client_id');
    let secret = text(body, 'client_secret');
    if (authorization?.startsWith('Basic ')) {
      const decoded = Buffer.from(authorization.slice(6), 'base64').toString('utf8');
      const colon = decoded.indexOf(':');
      if (colon > 0) {
        clientId = decodeURIComponent(decoded.slice(0, colon));
        secret = decodeURIComponent(decoded.slice(colon + 1));
      }
    }
    const client = clientId ? await this.getClient(clientId).catch(() => null) : null;
    if (!client) throw new OAuthError(OAuthErrorCode.InvalidClient, 'Client sconosciuto');
    if (client.secretHash) {
      const presented = Buffer.from(hex(secret ?? ''), 'hex');
      const expected = Buffer.from(client.secretHash, 'hex');
      if (!secret || !timingSafeEqual(presented, expected)) {
        throw new OAuthError(OAuthErrorCode.InvalidClient, 'Credenziali del client non valide');
      }
    }
    return client;
  }

  /** Corrispondenza esatta; per i redirect HTTP su loopback la porta può cambiare (RFC 8252). */
  private matchRedirectUri(client: OAuthClient, requested?: string): string | null {
    if (!requested) return client.redirectUris.length === 1 ? client.redirectUris[0] : null;
    if (client.redirectUris.includes(requested)) return requested;
    try {
      const url = new URL(requested);
      if (url.protocol !== 'http:' || !LOOPBACK_HOSTS.has(url.hostname)) return null;
      const portless = (value: URL) => `${value.protocol}//${value.hostname}${value.pathname}${value.search}`;
      const match = client.redirectUris.some((uri) => {
        try {
          return portless(new URL(uri)) === portless(url);
        } catch {
          return false;
        }
      });
      return match ? requested : null;
    } catch {
      return null;
    }
  }

  private redirectWith(redirectUri: string, params: Record<string, string | undefined>) {
    const url = new URL(redirectUri);
    for (const [key, value] of Object.entries({ ...params, iss: params.iss ?? publicApiUrl() })) {
      if (value !== undefined) url.searchParams.set(key, value);
    }
    return url.toString();
  }

  private pendingKey(requestId: string) {
    return `mcp:oauth:request:${hex(requestId)}`;
  }

  private codeKey(code: string) {
    return `mcp:oauth:code:${hex(code)}`;
  }
}

/** HTTPS, HTTP solo su loopback, oppure uno schema privato di un'app (es. com.example.app:/cb). */
export function isAcceptableRedirectUri(uri: string): boolean {
  try {
    const url = new URL(uri);
    if (url.hash) return false;
    if (url.protocol === 'https:') return true;
    if (url.protocol === 'http:') return LOOPBACK_HOSTS.has(url.hostname);
    return /^[a-z][a-z0-9+-]*(\.[a-z0-9+-]+)+:$/i.test(url.protocol);
  } catch {
    return false;
  }
}
