-- Daily health counters per trend source and region, written by the trend fetcher.
-- Global (not workspace-scoped): RLS on with no policy, so only the server can touch it.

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

ALTER TABLE "SourceHealthDaily" ENABLE ROW LEVEL SECURITY;
