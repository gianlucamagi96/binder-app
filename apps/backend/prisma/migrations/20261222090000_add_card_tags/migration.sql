-- CreateTable
CREATE TABLE "CardTag" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "tagKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CardTag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CardTag_userId_tagKey_idx" ON "CardTag"("userId", "tagKey");

-- CreateIndex
CREATE UNIQUE INDEX "CardTag_userId_cardId_tagKey_key" ON "CardTag"("userId", "cardId", "tagKey");

-- AddForeignKey
ALTER TABLE "CardTag" ADD CONSTRAINT "CardTag_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
