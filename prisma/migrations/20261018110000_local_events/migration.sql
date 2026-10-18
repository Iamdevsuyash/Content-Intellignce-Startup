-- Festival and local event calendar for the trend fetcher. Global table; RLS on with no policy (server only).
CREATE TABLE "LocalEvent" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "aliases" TEXT[],
    "kind" TEXT NOT NULL,
    "states" TEXT[],
    "cities" TEXT[],
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "leadDays" INTEGER NOT NULL,
    "peakDays" INTEGER NOT NULL,
    "industryAffinity" JSONB NOT NULL,
    "sensitivity" TEXT NOT NULL DEFAULT 'celebration',
    "source" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocalEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LocalEvent_year_startDate_idx" ON "LocalEvent"("year", "startDate");

ALTER TABLE "LocalEvent" ENABLE ROW LEVEL SECURITY;
