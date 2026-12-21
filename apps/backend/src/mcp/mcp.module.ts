import { Module, RequestMethod, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { BindersModule } from '../binders/binders.module';
import { CatalogModule } from '../catalog/catalog.module';
import { CollectionModule } from '../collection/collection.module';
import { WishlistModule } from '../wishlist/wishlist.module';
import { McpAccessController } from './mcp-access.controller';
import { McpAuthMiddleware } from './mcp-auth.middleware';
import { McpController } from './mcp.controller';
import { McpGrantsService } from './mcp-grants.service';
import { McpToolsService } from './mcp-tools.service';
import { OAuthController } from './oauth.controller';
import { OAuthService } from './oauth.service';

/**
 * Server MCP remoto di Binder: /mcp per i connettori (Claude, ChatGPT...),
 * con il suo Authorization Server OAuth e la gestione degli accessi dall'app.
 * I tool riusano i service di binder, catalogo, collezione e wishlist.
 */
@Module({
  imports: [BindersModule, CatalogModule, CollectionModule, WishlistModule, PassportModule.register({})],
  controllers: [McpController, OAuthController, McpAccessController],
  providers: [McpGrantsService, McpToolsService, OAuthService],
})
export class McpModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(McpAuthMiddleware).forRoutes({ path: 'mcp', method: RequestMethod.ALL });
  }
}
