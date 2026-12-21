import { HttpException, Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/server';
import { originValidation, requireBearerAuth } from '@modelcontextprotocol/express';
import { RATE_LIMITS, RateLimitService } from '../rate-limit/rate-limit.service';
import { McpGrantsService, type McpCaller } from './mcp-grants.service';
import { allowedOriginHostnames, mcpResourceUrl } from './mcp.config';

/**
 * Davanti a /mcp: Origin valido (403 altrimenti, contro DNS rebinding e
 * siti terzi nel browser), Bearer token valido per questa risorsa (401 con
 * WWW-Authenticate che indica i metadati OAuth) e rate limit per accesso.
 * Ogni richiesta finisce nel log, anche quelle rifiutate.
 */
@Injectable()
export class McpAuthMiddleware implements NestMiddleware {
  private readonly origin: RequestHandler;
  private readonly bearer: RequestHandler;
  private readonly logger = new Logger('Mcp');

  constructor(
    grants: McpGrantsService,
    private readonly rateLimit: RateLimitService,
  ) {
    const resource = new URL(mcpResourceUrl());
    this.origin = originValidation(allowedOriginHostnames());
    this.bearer = requireBearerAuth({
      verifier: grants,
      resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource),
      expectedResource: resource,
    });
  }

  use(req: Request, res: Response, next: NextFunction) {
    if (req.method === 'OPTIONS') return next();
    this.logOnFinish(req, res);
    this.origin(req, res, (originError?: unknown) => {
      if (originError) return next(originError);
      this.bearer(req, res, (authError?: unknown) => {
        if (authError) return next(authError);
        const caller = req.auth?.extra as McpCaller | undefined;
        this.rateLimit
          .consume(RATE_LIMITS.mcpRequests, caller?.grantId ?? 'unknown')
          .then(() => next())
          .catch((error: unknown) => {
            if (!(error instanceof HttpException)) return next(error);
            res.status(error.getStatus()).json({
              jsonrpc: '2.0',
              error: { code: -32000, message: RATE_LIMITS.mcpRequests.message },
              id: null,
            });
          });
      });
    });
  }

  private logOnFinish(req: Request, res: Response) {
    const started = Date.now();
    res.on('finish', () => {
      const body = (req.body ?? {}) as { method?: unknown; params?: { name?: unknown } };
      const rpc = typeof body.method === 'string' ? body.method : req.method;
      const tool = rpc === 'tools/call' && typeof body.params?.name === 'string' ? ` ${body.params.name}` : '';
      const caller = req.auth?.extra as McpCaller | undefined;
      const who = caller ? `user=${caller.userId} grant=${caller.grantId}` : `ip=${req.ip}`;
      const line = `${rpc}${tool} ${who} → ${res.statusCode} ${Date.now() - started}ms`;
      if (res.statusCode >= 400) this.logger.warn(line);
      else this.logger.log(line);
    });
  }
}
