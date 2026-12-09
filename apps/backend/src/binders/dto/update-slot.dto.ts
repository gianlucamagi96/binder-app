import { IsIn, IsInt, IsOptional, IsString, Matches, Min, ValidateIf } from 'class-validator';
import type { GradingCompany } from '@prisma/client';
import { LANGUAGES, VARIANTS } from '../card-attributes';
import { ALL_GRADES, COMPANIES } from '../../graded/grading';
import { CERT_PATTERN } from '../../graded/dto';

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

  /** Carta gradata: società, voto e certificato (null li toglie). */
  @IsOptional()
  @IsIn(COMPANIES)
  gradingCompany?: GradingCompany | null;

  @IsOptional()
  @IsIn(ALL_GRADES)
  grade?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(CERT_PATTERN, { message: 'Numero di certificato non valido' })
  certNumber?: string | null;
}
