import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { TcgGamesModule } from './tcg-games/tcg-games.module';
import { UsersModule } from './users/users.module';
import { RedisModule } from './redis/redis.module';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { CatalogModule } from './catalog/catalog.module';
import { BindersModule } from './binders/binders.module';
import { WishlistModule } from './wishlist/wishlist.module';
import { GradedModule } from './graded/graded.module';
import { ChatModule } from './chat/chat.module';
import { ScansModule } from './scans/scans.module';
import { PricingModule } from './pricing/pricing.module';
import { CollectionModule } from './collection/collection.module';
import { McpModule } from './mcp/mcp.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    RedisModule,
    RateLimitModule,
    AuthModule,
    TcgGamesModule,
    UsersModule,
    CatalogModule,
    BindersModule,
    WishlistModule,
    GradedModule,
    ChatModule,
    ScansModule,
    PricingModule,
    CollectionModule,
    McpModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule {}
