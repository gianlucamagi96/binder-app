import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { SafeUser } from '../auth/types/jwt-payload.type';
import { CollectionService } from './collection.service';
import { ImportCsvDto } from './dto';
import { OwnedCardsService } from './owned-cards.service';

@Controller('collection')
@UseGuards(JwtAuthGuard)
export class CollectionController {
  constructor(
    private readonly collection: CollectionService,
    private readonly ownedCards: OwnedCardsService,
  ) {}

  @Get('summary')
  summary(@CurrentUser() user: SafeUser) {
    return this.collection.summary(user.id);
  }

  @Get('duplicates')
  duplicates(@CurrentUser() user: SafeUser) {
    return this.collection.duplicates(user.id);
  }

  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  export(@CurrentUser() user: SafeUser) {
    return this.collection.exportCsv(user.id);
  }

  // "Ce l'ho" / "Non ce l'ho": il binder personale "Le mie carte".
  @Get('owned')
  ownedIds(@CurrentUser() user: SafeUser) {
    return this.ownedCards.ownedIds(user.id);
  }

  @Get('owned/:cardId')
  ownership(@CurrentUser() user: SafeUser, @Param('cardId') cardId: string) {
    return this.ownedCards.status(user.id, cardId);
  }

  @Put('owned/:cardId')
  markOwned(@CurrentUser() user: SafeUser, @Param('cardId') cardId: string) {
    return this.ownedCards.markOwned(user.id, cardId);
  }

  @Delete('owned/:cardId')
  markNotOwned(@CurrentUser() user: SafeUser, @Param('cardId') cardId: string) {
    return this.ownedCards.markNotOwned(user.id, cardId);
  }

  @Post('import')
  import(@CurrentUser() user: SafeUser, @Body() dto: ImportCsvDto) {
    return this.collection.importCsv(user.id, dto.binderId, dto.csv);
  }
}
