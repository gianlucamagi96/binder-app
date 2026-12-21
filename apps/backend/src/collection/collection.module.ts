import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { CatalogModule } from '../catalog/catalog.module';
import { PricingModule } from '../pricing/pricing.module';
import { GradedModule } from '../graded/graded.module';
import { CollectionController } from './collection.controller';
import { CollectionService } from './collection.service';
import { OwnedCardsService } from './owned-cards.service';

@Module({
  imports: [CatalogModule, PricingModule, GradedModule, PassportModule.register({})],
  controllers: [CollectionController],
  providers: [CollectionService, OwnedCardsService],
  exports: [OwnedCardsService, CollectionService],
})
export class CollectionModule {}
