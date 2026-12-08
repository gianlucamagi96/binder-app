import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { CATALOG_LANGUAGES, type CatalogLanguage } from '../catalog-language';
import type { CardSort } from '../card-search';

export const CARD_SORTS: readonly CardSort[] = ['relevance', 'newest', 'oldest'];

export class SearchQueryDto {
  @IsString()
  @MinLength(2, { message: 'Inserisci almeno 2 caratteri per la ricerca' })
  q: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  page?: number;

  @IsOptional()
  @IsIn(CATALOG_LANGUAGES, { message: 'Lingua non supportata' })
  lang?: CatalogLanguage;

  @IsOptional()
  @IsIn(CARD_SORTS, { message: 'Ordinamento non supportato' })
  sort?: CardSort;

  // Id delle espansioni separati da virgola.
  @IsOptional()
  @IsString()
  @MaxLength(400)
  set?: string;
}
