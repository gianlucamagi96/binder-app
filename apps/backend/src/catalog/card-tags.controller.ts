import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { SafeUser } from '../auth/types/jwt-payload.type';
import { CardTagsService, MAX_TAG_LENGTH } from './card-tags.service';

export class AddCardTagDto {
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TAG_LENGTH)
  tag: string;
}

export class RemoveCardTagQueryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TAG_LENGTH)
  tag: string;
}

// Tag di ricerca personali dell'utente.
@Controller('card-tags')
@UseGuards(JwtAuthGuard)
export class CardTagsController {
  constructor(private readonly cardTags: CardTagsService) {}

  @Get()
  list(@CurrentUser() user: SafeUser) {
    return this.cardTags.list(user.id);
  }

  @Get('cards/:cardId')
  forCard(@CurrentUser() user: SafeUser, @Param('cardId') cardId: string) {
    return this.cardTags.forCard(user.id, cardId);
  }

  @Post('cards/:cardId')
  add(@CurrentUser() user: SafeUser, @Param('cardId') cardId: string, @Body() body: AddCardTagDto) {
    return this.cardTags.add(user.id, cardId, body.tag);
  }

  @Delete('cards/:cardId')
  remove(
    @CurrentUser() user: SafeUser,
    @Param('cardId') cardId: string,
    @Query() query: RemoveCardTagQueryDto,
  ) {
    return this.cardTags.remove(user.id, cardId, query.tag);
  }
}
