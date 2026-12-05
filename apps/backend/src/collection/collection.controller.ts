import { Body, Controller, Get, Header, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { SafeUser } from '../auth/types/jwt-payload.type';
import { CollectionService } from './collection.service';
import { ImportCsvDto } from './dto';

@Controller('collection')
@UseGuards(JwtAuthGuard)
export class CollectionController {
  constructor(private readonly collection: CollectionService) {}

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

  @Post('import')
  import(@CurrentUser() user: SafeUser, @Body() dto: ImportCsvDto) {
    return this.collection.importCsv(user.id, dto.binderId, dto.csv);
  }
}
