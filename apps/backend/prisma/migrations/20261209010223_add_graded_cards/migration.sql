-- CreateEnum
CREATE TYPE "GradingCompany" AS ENUM ('PSA', 'BGS', 'CGC', 'CCC', 'GRAAD');

-- AlterTable
ALTER TABLE "BinderSlot" ADD COLUMN     "certNumber" TEXT,
ADD COLUMN     "grade" TEXT,
ADD COLUMN     "gradingCompany" "GradingCompany";

-- CreateTable
CREATE TABLE "GradedPriceSnapshot" (
    "id" TEXT NOT NULL,
    "tcgdexCardId" TEXT NOT NULL,
    "company" "GradingCompany" NOT NULL,
    "grade" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "median" DECIMAL(10,2) NOT NULL,
    "low" DECIMAL(10,2) NOT NULL,
    "count" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GradedPriceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GradedWatch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tcgdexCardId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GradedWatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GradedCert" (
    "id" TEXT NOT NULL,
    "company" "GradingCompany" NOT NULL,
    "certNumber" TEXT NOT NULL,
    "tcgdexCardId" TEXT,
    "grade" TEXT,
    "description" TEXT,
    "totalPopulation" INTEGER,
    "populationHigher" INTEGER,
    "data" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GradedCert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GradedPriceSnapshot_tcgdexCardId_day_idx" ON "GradedPriceSnapshot"("tcgdexCardId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "GradedPriceSnapshot_tcgdexCardId_company_grade_day_key" ON "GradedPriceSnapshot"("tcgdexCardId", "company", "grade", "day");

-- CreateIndex
CREATE UNIQUE INDEX "GradedWatch_userId_tcgdexCardId_key" ON "GradedWatch"("userId", "tcgdexCardId");

-- CreateIndex
CREATE INDEX "GradedCert_tcgdexCardId_idx" ON "GradedCert"("tcgdexCardId");

-- CreateIndex
CREATE UNIQUE INDEX "GradedCert_company_certNumber_key" ON "GradedCert"("company", "certNumber");

-- AddForeignKey
ALTER TABLE "GradedWatch" ADD CONSTRAINT "GradedWatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
