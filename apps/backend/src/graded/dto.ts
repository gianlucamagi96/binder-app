import { IsIn, IsString, Matches, MaxLength } from 'class-validator';
import type { GradingCompany } from '@prisma/client';
import { COMPANIES } from './grading';

export const CERT_PATTERN = /^[0-9A-Za-z-]{4,20}$/;

export class CertParamsDto {
  @IsIn(COMPANIES)
  company: GradingCompany;

  @Matches(CERT_PATTERN, { message: 'Numero di certificato non valido' })
  cert: string;
}

export class LinkCertDto {
  @IsString()
  @MaxLength(80)
  tcgdexCardId: string;
}
