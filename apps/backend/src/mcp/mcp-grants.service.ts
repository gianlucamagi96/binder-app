import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import type { McpGrant } from '@prisma/client';
import { OAuthError, OAuthErrorCode, type AuthInfo, type OAuthTokenVerifier } from '@modelcontextprotocol/server';
import { PrismaService } from '../prisma/prisma.service';
import { mcpResourceUrl } from './mcp.config';

const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 60 * 24 * 60 * 60;
// lastUsedAt si aggiorna al massimo ogni 5 minuti per accesso.
const LAST_USED_RESOLUTION_MS = 5 * 60 * 1000;

export const PERSONAL_TOKEN_DAYS = [30, 90, 365] as const;

/** Chi sta chiamando il server MCP: lo legge ogni tool da ctx.http.authInfo.extra. */
export type McpCaller = {
  userId: string;
  grantId: string;
  grantName: string;
  scopes: string[];
};

export type OAuthTokenResponse = {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
};

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const newToken = (prefix: string) => `${prefix}_${randomBytes(32).toString('base64url')}`;
const inSeconds = (seconds: number) => new Date(Date.now() + seconds * 1000);

/**
 * Accessi dei connettori MCP: token personali creati nell'app e
 * autorizzazioni OAuth. Si salvano solo gli hash; revocare è cancellare.
 */
@Injectable()
export class McpGrantsService implements OAuthTokenVerifier {
  private readonly logger = new Logger(McpGrantsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async createPersonalToken(
    userId: string,
    input: { name: string; scopes: string[]; expiresInDays: number },
  ) {
    const token = newToken('bnd_pat');
    const grant = await this.prisma.mcpGrant.create({
      data: {
        userId,
        kind: 'PERSONAL',
        name: input.name.trim(),
        scopes: input.scopes,
        accessTokenHash: hash(token),
        accessExpiresAt: inSeconds(input.expiresInDays * 24 * 60 * 60),
      },
    });
    // Il token in chiaro si vede solo adesso.
    return { token, grant: this.view(grant) };
  }

  async list(userId: string) {
    const grants = await this.prisma.mcpGrant.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return grants.map((grant) => this.view(grant));
  }

  async revoke(userId: string, grantId: string) {
    const { count } = await this.prisma.mcpGrant.deleteMany({ where: { id: grantId, userId } });
    if (count === 0) throw new NotFoundException('Accesso non trovato');
    return { success: true };
  }

  async issueOAuthTokens(
    userId: string,
    client: { id: string; name: string },
    scopes: string[],
  ): Promise<OAuthTokenResponse> {
    const access = newToken('bnd_at');
    const refresh = newToken('bnd_rt');
    await this.prisma.mcpGrant.create({
      data: {
        userId,
        kind: 'OAUTH',
        name: client.name,
        clientId: client.id,
        scopes,
        accessTokenHash: hash(access),
        accessExpiresAt: inSeconds(ACCESS_TOKEN_TTL_SECONDS),
        refreshTokenHash: hash(refresh),
        refreshExpiresAt: inSeconds(REFRESH_TOKEN_TTL_SECONDS),
      },
    });
    return this.tokenResponse(access, refresh, scopes);
  }

  /**
   * Refresh con rotazione (OAuth 2.1): il vecchio refresh token smette di
   * valere. Si può solo restringere lo scope, mai allargarlo.
   */
  async refresh(refreshToken: string, clientId: string, requestedScope?: string) {
    const grant = await this.prisma.mcpGrant.findUnique({
      where: { refreshTokenHash: hash(refreshToken) },
    });
    if (!grant || grant.kind !== 'OAUTH' || grant.clientId !== clientId) return null;
    if (!grant.refreshExpiresAt || grant.refreshExpiresAt <= new Date()) {
      await this.prisma.mcpGrant.delete({ where: { id: grant.id } }).catch(() => undefined);
      return null;
    }
    const requested = requestedScope?.split(' ').filter(Boolean);
    if (requested?.some((scope) => !grant.scopes.includes(scope))) {
      throw new OAuthError(OAuthErrorCode.InvalidScope, 'Lo scope richiesto supera quello concesso');
    }
    const scopes = requested?.length ? requested : grant.scopes;
    const access = newToken('bnd_at');
    const refresh = newToken('bnd_rt');
    const { count } = await this.prisma.mcpGrant.updateMany({
      // Solo se nel frattempo nessun altro ha già ruotato lo stesso token.
      where: { id: grant.id, refreshTokenHash: grant.refreshTokenHash },
      data: {
        scopes,
        accessTokenHash: hash(access),
        accessExpiresAt: inSeconds(ACCESS_TOKEN_TTL_SECONDS),
        refreshTokenHash: hash(refresh),
        refreshExpiresAt: inSeconds(REFRESH_TOKEN_TTL_SECONDS),
      },
    });
    return count === 1 ? this.tokenResponse(access, refresh, scopes) : null;
  }

  /** Revoca (RFC 7009): il token può essere di accesso o di refresh. */
  async revokeToken(token: string) {
    const tokenHash = hash(token);
    await this.prisma.mcpGrant.deleteMany({
      where: { OR: [{ accessTokenHash: tokenHash }, { refreshTokenHash: tokenHash }] },
    });
  }

  /** Verifica di un access token, usata da requireBearerAuth su /mcp. */
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const grant = token.startsWith('bnd_')
      ? await this.prisma.mcpGrant.findUnique({ where: { accessTokenHash: hash(token) } })
      : null;
    if (!grant || grant.accessExpiresAt <= new Date()) {
      throw new OAuthError(OAuthErrorCode.InvalidToken, 'Token non valido o scaduto');
    }
    if (!grant.lastUsedAt || Date.now() - grant.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS) {
      this.prisma.mcpGrant
        .update({ where: { id: grant.id }, data: { lastUsedAt: new Date() } })
        .catch((error) => this.logger.warn(`lastUsedAt non aggiornato: ${String(error)}`));
    }
    const caller: McpCaller = {
      userId: grant.userId,
      grantId: grant.id,
      grantName: grant.name,
      scopes: grant.scopes,
    };
    return {
      token,
      clientId: grant.clientId ?? `personal:${grant.id}`,
      scopes: grant.scopes,
      expiresAt: Math.floor(grant.accessExpiresAt.getTime() / 1000),
      resource: new URL(mcpResourceUrl()),
      extra: caller,
    };
  }

  private tokenResponse(access: string, refresh: string, scopes: string[]): OAuthTokenResponse {
    return {
      access_token: access,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refresh,
      scope: scopes.join(' '),
    };
  }

  private view(grant: McpGrant) {
    return {
      id: grant.id,
      kind: grant.kind,
      name: grant.name,
      scopes: grant.scopes,
      createdAt: grant.createdAt,
      lastUsedAt: grant.lastUsedAt,
      // Un token personale scade con l'access token; un accesso OAuth con il refresh.
      expiresAt: grant.kind === 'PERSONAL' ? grant.accessExpiresAt : grant.refreshExpiresAt,
    };
  }
}
