import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { CatalogModule } from '../catalog/catalog.module';
import { PricingModule } from '../pricing/pricing.module';
import { GradedController } from './graded.controller';
import { GradedService } from './graded.service';
import { PsaClient } from './psa.client';

@Module({
  imports: [CatalogModule, PricingModule, PassportModule.register({})],
  controllers: [GradedController],
  providers: [GradedService, PsaClient],
  exports: [GradedService],
})
export class GradedModule {}
