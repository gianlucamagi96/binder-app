import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import type { SafeUser } from '../auth/types/jwt-payload.type';
import { CardTagsService } from './card-tags.service';
import { TcgdexService } from './tcgdex.service';
import { PaginationQueryDto } from './dto/pagination-query.dto';
import { SearchQueryDto } from './dto/search-query.dto';
import { ExpansionsQueryDto } from './dto/expansions-query.dto';
import { IdentifyCardsQueryDto } from './dto/identify-cards-query.dto';
import { LanguageQueryDto } from './dto/language-query.dto';

const DEFAULT_EXPANSIONS_LIMIT = 10;
const DEFAULT_FEATURED_LIMIT = 12;
const DEFAULT_SEARCH_LIMIT = 20;
const DEFAULT_CATALOG_EXPANSIONS_LIMIT = 24;

@Controller('catalog')
export class CatalogController {
  constructor(
    private readonly tcgdexService: TcgdexService,
    private readonly cardTags: CardTagsService,
  ) {}

  @Get('expansions')
  listExpansions(@Query() query: ExpansionsQueryDto) {
    return this.tcgdexService.listExpansions(
      query.limit ?? DEFAULT_CATALOG_EXPANSIONS_LIMIT,
      query.cursor,
      query.q,
      query.lang,
    );
  }

  @Get('expansions/recent')
  getRecentExpansions(@Query() query: PaginationQueryDto) {
    return this.tcgdexService.getRecentExpansions(
      query.limit ?? DEFAULT_EXPANSIONS_LIMIT,
    );
  }

  @Get('expansions/:id')
  getExpansionDetail(@Param('id') id: string, @Query() query: LanguageQueryDto) {
    return this.tcgdexService.getExpansionDetail(id, query.lang);
  }

  @Get('cards/featured')
  getFeaturedCards(@Query() query: PaginationQueryDto) {
    return this.tcgdexService.getFeaturedCards(
      query.limit ?? DEFAULT_FEATURED_LIMIT,
    );
  }

  @Get('cards/identify')
  identifyCards(@Query() query: IdentifyCardsQueryDto) {
    return this.tcgdexService.identifyCards(query.name ?? '', query.number ?? '');
  }

  // Pubblica; con una sessione valida la ricerca usa anche i tag personali.
  @Get('cards/search')
  @UseGuards(OptionalJwtAuthGuard)
  async searchCards(@Query() query: SearchQueryDto, @CurrentUser() user: SafeUser | null) {
    const personal = user ? await this.cardTags.searchMap(user.id) : undefined;
    return this.tcgdexService.searchCards(
      query.q,
      query.limit ?? DEFAULT_SEARCH_LIMIT,
      query.page ?? 1,
      query.lang,
      {
        sort: query.sort,
        setIds: query.set
          ?.split(',')
          .map((id) => id.trim())
          .filter(Boolean)
          .slice(0, 20),
        personal,
      },
    );
  }

  // Dopo le rotte "cards/<nome>": qui arriva solo un id di carta
  // ("sv03.5-025", "ja:SV2a-025", "zh-cn:CBB1C-0107").
  @Get('cards/:id')
  async getCard(@Param('id') id: string) {
    const card = (await this.tcgdexService.isExcludedCard(id))
      ? null
      : await this.tcgdexService.getCardDetail(id);
    if (!card) throw new NotFoundException('Carta non trovata');
    return card;
  }

  // Tag automatici della carta, con le parole che la cercano.
  @Get('cards/:id/tags')
  async getCardTags(@Param('id') id: string) {
    const tags = (await this.tcgdexService.isExcludedCard(id))
      ? null
      : await this.tcgdexService.getCardTags(id);
    if (!tags) throw new NotFoundException('Carta non trovata');
    return tags;
  }

  @Get('illustrators')
  searchIllustrators(@Query() query: SearchQueryDto) {
    return this.tcgdexService.searchIllustrators(
      query.q,
      query.limit ?? DEFAULT_SEARCH_LIMIT,
    );
  }
}
