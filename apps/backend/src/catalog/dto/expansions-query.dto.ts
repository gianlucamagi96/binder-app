import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { CATALOG_LANGUAGES, type CatalogLanguage } from '../catalog-language';

export class ExpansionsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  // Cursor opaco (offset nella lista Redis): stringa base64url, non un page number TCGdex.
  @IsOptional()
  @IsString()
  @MaxLength(64)
  cursor?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @IsIn(CATALOG_LANGUAGES, { message: 'Lingua non supportata' })
  lang?: CatalogLanguage;
}
