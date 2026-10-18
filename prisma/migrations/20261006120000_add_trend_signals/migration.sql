-- AlterTable
ALTER TABLE "Trend" ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "origin" TEXT NOT NULL DEFAULT 'seed',
ADD COLUMN     "signalId" TEXT;

-- CreateTable
CREATE TABLE "TrendSignal" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "traffic" INTEGER NOT NULL DEFAULT 0,
    "newsItems" JSONB NOT NULL DEFAULT '[]',
    "imageUrl" TEXT,
    "eventDate" DATE,
    "topic" TEXT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenCount" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "TrendSignal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrendObservation" (
    "id" TEXT NOT NULL,
    "signalId" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "traffic" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TrendObservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrendSignal_region_lastSeenAt_idx" ON "TrendSignal"("region", "lastSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "TrendSignal_source_key_region_key" ON "TrendSignal"("source", "key", "region");

-- CreateIndex
CREATE INDEX "TrendObservation_signalId_observedAt_idx" ON "TrendObservation"("signalId", "observedAt");

-- CreateIndex
CREATE INDEX "Trend_workspaceId_origin_idx" ON "Trend"("workspaceId", "origin");

-- AddForeignKey
ALTER TABLE "TrendObservation" ADD CONSTRAINT "TrendObservation_signalId_fkey" FOREIGN KEY ("signalId") REFERENCES "TrendSignal"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security. Trend signals are global and only read/written by the server (the Prisma
-- connection bypasses RLS), so no client-facing policies are granted.
ALTER TABLE "TrendSignal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TrendObservation" ENABLE ROW LEVEL SECURITY;
