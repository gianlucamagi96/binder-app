import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { CardTagsController } from './card-tags.controller';
import { CardTagsService } from './card-tags.service';
import { CatalogController } from './catalog.controller';
import { TcgdexService } from './tcgdex.service';

@Module({
  imports: [PassportModule.register({})],
  controllers: [CatalogController, CardTagsController],
  providers: [TcgdexService, CardTagsService],
  exports: [TcgdexService, CardTagsService],
})
export class CatalogModule {}
