import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { OAuthError } from '@modelcontextprotocol/server';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { SafeUser } from '../auth/types/jwt-payload.type';
import { RATE_LIMITS, RateLimitService } from '../rate-limit/rate-limit.service';
import { AuthorizationDecisionDto } from './dto';
import { OAuthService } from './oauth.service';

type Params = Record<string, unknown>;

const clientIp = (req: Request) =>
  (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() || req.ip || 'unknown';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/**
 * Authorization Server OAuth 2.1 per i connettori MCP, con i documenti di
 * discovery (RFC 8414 e RFC 9728) e gli endpoint usati dalla pagina di
 * consenso del frontend.
 */
@Controller()
export class OAuthController {
  constructor(
    private readonly oauth: OAuthService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Get('.well-known/oauth-authorization-server')
  authorizationServerMetadata() {
    return this.oauth.authorizationServerMetadata();
  }

  @Get(['.well-known/oauth-protected-resource', '.well-known/oauth-protected-resource/mcp'])
  protectedResourceMetadata() {
    return this.oauth.protectedResourceMetadata();
  }

  @Post('oauth/register')
  async register(@Body() body: Params, @Req() req: Request, @Res() res: Response) {
    await this.rateLimit.consume(RATE_LIMITS.oauthRegister, clientIp(req));
    await this.respond(res, 201, () => this.oauth.register(body ?? {}));
  }

  @Get('oauth/authorize')
  async authorize(@Query() query: Params, @Res() res: Response) {
    const outcome = await this.oauth.startAuthorization(query);
    if ('redirect' in outcome) return res.redirect(302, outcome.redirect);
    res
      .status(400)
      .type('html')
      .send(
        `<!doctype html><meta charset="utf-8"><title>Binder</title>` +
          `<p style="font-family:system-ui;max-width:32rem;margin:4rem auto">` +
          `Impossibile collegare il connettore: ${escapeHtml(outcome.error.error_description)}.</p>`,
      );
  }

  @Post('oauth/token')
  async token(
    @Body() body: Params,
    @Headers('authorization') authorization: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    await this.rateLimit.consume(RATE_LIMITS.oauthToken, clientIp(req));
    await this.respond(res, 200, () => this.oauth.token(body ?? {}, authorization));
  }

  @Post('oauth/revoke')
  async revoke(
    @Body() body: Params,
    @Headers('authorization') authorization: string | undefined,
    @Res() res: Response,
  ) {
    await this.respond(res, 200, async () => {
      await this.oauth.revoke(body ?? {}, authorization);
      return {};
    });
  }

  @Get('oauth/requests/:id')
  @UseGuards(JwtAuthGuard)
  describeRequest(@Param('id') id: string) {
    return this.oauth.describeRequest(id);
  }

  @Post('oauth/requests/:id/decision')
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  decide(
    @CurrentUser() user: SafeUser,
    @Param('id') id: string,
    @Body() dto: AuthorizationDecisionDto,
  ) {
    return this.oauth.decide(user.id, id, dto.approve, dto.scopes);
  }

  /** Risposte OAuth: JSON, mai in cache, errori nel formato di RFC 6749. */
  private async respond(res: Response, status: number, body: () => Promise<unknown>) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      res.status(status).json(await body());
    } catch (error) {
      if (!(error instanceof OAuthError)) throw error;
      res.status(error.code === 'invalid_client' ? 401 : 400).json(error.toResponseObject());
    }
  }
}
