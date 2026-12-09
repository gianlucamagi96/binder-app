-- CreateEnum
CREATE TYPE "WishlistType" AS ENUM ('STANDARD', 'MARKET');

-- CreateEnum
CREATE TYPE "WishlistPriority" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- AlterTable
ALTER TABLE "Wishlist" ADD COLUMN     "type" "WishlistType" NOT NULL DEFAULT 'STANDARD';

-- AlterTable
ALTER TABLE "WishlistItem" ADD COLUMN     "position" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "priority" "WishlistPriority" NOT NULL DEFAULT 'MEDIUM',
ADD COLUMN     "purchasePrice" DECIMAL(10,2),
ADD COLUMN     "purchasedAt" TIMESTAMP(3);
