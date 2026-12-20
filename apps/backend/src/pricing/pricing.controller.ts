import { Controller, Get, Ip, Param, Query } from '@nestjs/common';
import { RATE_LIMITS, RateLimitService } from '../rate-limit/rate-limit.service';
import { CardtraderService } from './cardtrader.service';
import { PriceQueryDto } from './price-query.dto';
import { PricingService } from './pricing.service';

@Controller('catalog/cards')
export class PricingController {
  constructor(
    private readonly pricingService: PricingService,
    private readonly cardtrader: CardtraderService,
    private readonly rateLimit: RateLimitService,
  ) {}

  // Endpoint pubblico come il resto del catalogo: il limite per IP protegge
  // la quota giornaliera di chiamate eBay.
  @Get(':id/prices')
  async getCardPrices(
    @Param('id') id: string,
    @Query() query: PriceQueryDto,
    @Ip() ip: string,
  ) {
    await this.rateLimit.consume(RATE_LIMITS.prices, ip);
    return this.pricingService.getCardPrices(id, query);
  }

  // A parte dagli altri prezzi: CardTrader risponde con i suoi tempi e la
  // sezione si carica senza far aspettare Cardmarket ed eBay.
  @Get(':id/prices/cardtrader')
  async getCardtraderPrices(
    @Param('id') id: string,
    @Query() query: PriceQueryDto,
    @Ip() ip: string,
  ) {
    await this.rateLimit.consume(RATE_LIMITS.prices, ip);
    return this.cardtrader.getPrices(id, query);
  }
}
