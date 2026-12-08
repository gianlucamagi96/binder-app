import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { BindersController } from './binders.controller';
import { BindersService } from './binders.service';
import { CatalogModule } from '../catalog/catalog.module';
import { CollectionModule } from '../collection/collection.module';

@Module({
  imports: [CatalogModule, CollectionModule, PassportModule.register({})],
  controllers: [BindersController],
  providers: [BindersService],
  exports: [BindersService],
})
export class BindersModule {}
