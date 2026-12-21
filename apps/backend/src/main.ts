import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Il frontend usa i cookie; i connettori MCP (anche da browser, come MCP
  // Inspector) solo il Bearer token: per loro CORS aperto ma senza
  // credenziali. Su /mcp l'Origin viene comunque verificato (McpAuthMiddleware).
  const frontend = process.env.FRONTEND_URL ?? 'http://localhost:3000';
  const connectorPaths = /^\/(mcp|oauth\/(token|register|revoke)|\.well-known\/)/;
  app.enableCors((req: { url?: string }, callback: (error: Error | null, options: CorsOptions) => void) =>
    callback(
      null,
      connectorPaths.test(req.url ?? '')
        ? {
            origin: true,
            credentials: false,
            exposedHeaders: ['WWW-Authenticate', 'Mcp-Session-Id', 'MCP-Protocol-Version'],
          }
        : { origin: frontend, credentials: true },
    ),
  );
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );
  await app.listen(process.env.PORT ?? 3001);
}
void bootstrap();
