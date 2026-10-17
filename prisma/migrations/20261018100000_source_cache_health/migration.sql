-- Phase 1 of the trend pipeline upgrade: shared source cache + daily source health.
-- Both tables are global (not workspace-scoped): RLS on with no policy, so only the server
-- (service role / table owner) can touch them.

CREATE TABLE "SourceCache" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "geoKey" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "queryHash" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "leaseUntil" TIMESTAMP(3),

    CONSTRAINT "SourceCache_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SourceCache_source_geoKey_lang_queryHash_key" ON "SourceCache"("source", "geoKey", "lang", "queryHash");
CREATE INDEX "SourceCache_expiresAt_idx" ON "SourceCache"("expiresAt");

CREATE TABLE "SourceHealthDaily" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "geoKey" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "ok" INTEGER NOT NULL DEFAULT 0,
    "empty" INTEGER NOT NULL DEFAULT 0,
    "error" INTEGER NOT NULL DEFAULT 0,
    "http429" INTEGER NOT NULL DEFAULT 0,
    "latencySamples" JSONB NOT NULL DEFAULT '[]',
    "p50Ms" INTEGER NOT NULL DEFAULT 0,
    "p95Ms" INTEGER NOT NULL DEFAULT 0,
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "newestItemAgeH" DOUBLE PRECISION,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SourceHealthDaily_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SourceHealthDaily_source_geoKey_day_key" ON "SourceHealthDaily"("source", "geoKey", "day");
CREATE INDEX "SourceHealthDaily_day_idx" ON "SourceHealthDaily"("day");

ALTER TABLE "SourceCache" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SourceHealthDaily" ENABLE ROW LEVEL SECURITY;
