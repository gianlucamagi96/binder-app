import { IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { LANGUAGES, VARIANTS } from '../card-attributes';

export class UpdateSlotDto {
  @IsOptional()
  @IsString()
  tcgdexCardId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  quantity?: number;

  @IsOptional()
  @IsString()
  condition?: string | null;

  @IsOptional()
  @IsIn(LANGUAGES)
  language?: string | null;

  @IsOptional()
  @IsIn(VARIANTS)
  variant?: string | null;
}
