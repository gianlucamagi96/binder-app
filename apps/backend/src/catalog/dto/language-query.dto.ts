import { IsIn, IsOptional } from 'class-validator';
import { CATALOG_LANGUAGES, type CatalogLanguage } from '../catalog-language';

export class LanguageQueryDto {
  @IsOptional()
  @IsIn(CATALOG_LANGUAGES, { message: 'Lingua non supportata' })
  lang?: CatalogLanguage;
}
