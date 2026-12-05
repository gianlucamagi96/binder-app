import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { CatalogModule } from '../catalog/catalog.module';
import { PricingModule } from '../pricing/pricing.module';
import { CollectionController } from './collection.controller';
import { CollectionService } from './collection.service';

@Module({
  imports: [CatalogModule, PricingModule, PassportModule.register({})],
  controllers: [CollectionController],
  providers: [CollectionService],
})
export class CollectionModule {}
