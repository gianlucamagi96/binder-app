import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { SafeUser } from '../auth/types/jwt-payload.type';
import { CertParamsDto, LinkCertDto } from './dto';
import { GradedService } from './graded.service';

@Controller('graded')
@UseGuards(JwtAuthGuard)
export class GradedController {
  constructor(private readonly graded: GradedService) {}

  @Get('dashboard')
  dashboard(@CurrentUser() user: SafeUser) {
    return this.graded.dashboard(user.id);
  }

  @Get('cards/:id')
  card(@CurrentUser() user: SafeUser, @Param('id') id: string) {
    return this.graded.cardOverview(user.id, id);
  }

  @Get('certs/:company/:cert')
  cert(@CurrentUser() user: SafeUser, @Param() params: CertParamsDto) {
    return this.graded.lookupCert(user.id, params.company, params.cert);
  }

  @Put('certs/:company/:cert/card')
  linkCert(@Param() params: CertParamsDto, @Body() dto: LinkCertDto) {
    return this.graded.linkCert(params.company, params.cert, dto.tcgdexCardId);
  }

  @Get('watch')
  watched(@CurrentUser() user: SafeUser) {
    return this.graded.listWatched(user.id);
  }

  @Post('watch/:cardId')
  watch(@CurrentUser() user: SafeUser, @Param('cardId') cardId: string) {
    return this.graded.watch(user.id, cardId);
  }

  @Delete('watch/:cardId')
  unwatch(@CurrentUser() user: SafeUser, @Param('cardId') cardId: string) {
    return this.graded.unwatch(user.id, cardId);
  }
}
