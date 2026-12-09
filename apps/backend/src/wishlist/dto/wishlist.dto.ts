import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export const WISHLIST_TYPES = ['STANDARD', 'MARKET'] as const;
export type WishlistTypeValue = (typeof WISHLIST_TYPES)[number];

export const WISHLIST_PRIORITIES = ['HIGH', 'MEDIUM', 'LOW'] as const;
export type WishlistPriorityValue = (typeof WISHLIST_PRIORITIES)[number];

export class CreateWishlistDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  /** Assente: STANDARD, come prima. */
  @IsOptional()
  @IsIn(WISHLIST_TYPES)
  type?: WishlistTypeValue;
}

export class UpdateWishlistDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;
}

export class AddWishlistItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  tcgdexCardId: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsIn(WISHLIST_PRIORITIES)
  priority?: WishlistPriorityValue;
}

export class BulkAddWishlistItemsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  tcgdexCardIds: string[];
}

export class UpdateWishlistItemDto {
  @IsOptional()
  @IsIn(WISHLIST_PRIORITIES)
  priority?: WishlistPriorityValue;

  /** Prezzo pagato in EUR; null annulla l'acquisto. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(99_999_999)
  purchasePrice?: number | null;
}

export class ReorderWishlistDto {
  /** Tutte le voci della wishlist, nel nuovo ordine. */
  @IsArray()
  @ArrayMaxSize(2000)
  @IsString({ each: true })
  itemIds: string[];
}
