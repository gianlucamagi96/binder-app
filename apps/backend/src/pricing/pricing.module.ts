import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { CardtraderClient } from './cardtrader.client';
import { CardtraderService } from './cardtrader.service';
import { EbayClient } from './ebay.client';
import { PricingController } from './pricing.controller';
import { PricingService } from './pricing.service';
import { MarketService } from './market.service';

@Module({
  imports: [CatalogModule],
  controllers: [PricingController],
  providers: [PricingService, EbayClient, MarketService, CardtraderClient, CardtraderService],
  exports: [MarketService, EbayClient, PricingService],
})
export class PricingModule {}
