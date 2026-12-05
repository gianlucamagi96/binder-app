import { IsString, IsUUID, MaxLength } from 'class-validator';

export class ImportCsvDto {
  @IsUUID()
  binderId: string;

  @IsString()
  @MaxLength(80_000, { message: 'File troppo grande: dividilo in più importazioni' })
  csv: string;
}
