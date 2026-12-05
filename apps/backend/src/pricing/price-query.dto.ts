import { IsIn, IsOptional } from 'class-validator';
import { LANGUAGES, VARIANTS } from '../binders/card-attributes';
import type { Language, Variant } from './attribute-filter';

export class PriceQueryDto {
  @IsOptional()
  @IsIn(LANGUAGES)
  language?: Language;

  @IsOptional()
  @IsIn(VARIANTS)
  variant?: Variant;
}
