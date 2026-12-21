import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PERSONAL_TOKEN_DAYS } from './mcp-grants.service';
import { SUPPORTED_SCOPES } from './mcp.config';

export class CreatePersonalTokenDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Scegli almeno un permesso' })
  @IsIn(SUPPORTED_SCOPES, { each: true, message: 'Permesso sconosciuto' })
  scopes: string[];

  @Type(() => Number)
  @IsInt()
  @IsIn(PERSONAL_TOKEN_DAYS, { message: 'Durata non valida' })
  expiresInDays: number;
}

export class AuthorizationDecisionDto {
  @IsBoolean()
  approve: boolean;

  @IsOptional()
  @IsArray()
  @IsIn(SUPPORTED_SCOPES, { each: true, message: 'Permesso sconosciuto' })
  scopes?: string[];
}
