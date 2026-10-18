-- Phase 4: observation + feedback logging. Additive. Tenant tables get the membership RLS rule;
-- global tables (observations, reliability) are server-only.

ALTER TABLE "TrendScan" ADD COLUMN "rankVersion" TEXT NOT NULL DEFAULT 'v1';
ALTER TABLE "TrendScan" ADD COLUMN "weightsVersion" TEXT;
ALTER TABLE "TrendScan" ADD COLUMN "weightsSnapshot" JSONB;

CREATE TABLE "SourceObservation" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "geoKey" TEXT NOT NULL,
    "signalId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "rawVolume" DOUBLE PRECISION,
    "sourceRank" INTEGER,
    "intensity" DOUBLE PRECISION,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SourceObservation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SourceObservation_source_geoKey_observedAt_idx" ON "SourceObservation"("source", "geoKey", "observedAt");
CREATE INDEX "SourceObservation_signalId_idx" ON "SourceObservation"("signalId");

CREATE TABLE "TrendCluster" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "scanId" TEXT NOT NULL,
    "clusterKey" TEXT NOT NULL,
    "trendId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "momentum" DOUBLE PRECISION NOT NULL,
    "geoLevel" TEXT,
    "sources" TEXT[],
    "safetyLabel" TEXT,
    "safe" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrendCluster_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TrendCluster_workspaceId_scanId_idx" ON "TrendCluster"("workspaceId", "scanId");
CREATE INDEX "TrendCluster_workspaceId_clusterKey_createdAt_idx" ON "TrendCluster"("workspaceId", "clusterKey", "createdAt");

CREATE TABLE "TrendFeedback" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "scanId" TEXT NOT NULL,
    "clusterKey" TEXT NOT NULL,
    "trendId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "position" INTEGER,
    "contributingSources" JSONB NOT NULL,
    "generationId" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrendFeedback_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TrendFeedback_workspaceId_createdAt_idx" ON "TrendFeedback"("workspaceId", "createdAt");
CREATE INDEX "TrendFeedback_clusterKey_event_idx" ON "TrendFeedback"("clusterKey", "event");
CREATE INDEX "TrendFeedback_generationId_idx" ON "TrendFeedback"("generationId");

CREATE TABLE "SourceReliability" (
    "id" TEXT NOT NULL,
    "weightsVersion" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "geoKey" TEXT NOT NULL DEFAULT '',
    "okRateEwma" DOUBLE PRECISION,
    "healthScore" DOUBLE PRECISION,
    "agreementRbo" DOUBLE PRECISION,
    "corroborationRate" DOUBLE PRECISION,
    "leadLagHours" DOUBLE PRECISION,
    "uniqueContribution" DOUBLE PRECISION,
    "alpha" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "beta" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "n" INTEGER NOT NULL DEFAULT 0,
    "priorWeight" DOUBLE PRECISION NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SourceReliability_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SourceReliability_weightsVersion_source_scope_geoKey_key" ON "SourceReliability"("weightsVersion", "source", "scope", "geoKey");
CREATE INDEX "SourceReliability_computedAt_idx" ON "SourceReliability"("computedAt");

CREATE TABLE "TrendPostLink" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "generationId" TEXT NOT NULL,
    "scanId" TEXT NOT NULL,
    "clusterKey" TEXT NOT NULL,
    "trendId" TEXT NOT NULL,
    "contributingSources" JSONB NOT NULL,
    "postId" TEXT,
    "publishedAt" TIMESTAMP(3),
    "engagementRatio" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrendPostLink_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TrendPostLink_generationId_key" ON "TrendPostLink"("generationId");
CREATE INDEX "TrendPostLink_workspaceId_clusterKey_idx" ON "TrendPostLink"("workspaceId", "clusterKey");

ALTER TABLE "SourceObservation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SourceReliability" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TrendCluster" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TrendFeedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TrendPostLink" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workspace_members_can_access_trend_clusters" ON "TrendCluster"
  FOR ALL USING (EXISTS (SELECT 1 FROM "WorkspaceMembership" wm WHERE wm."workspaceId" = "TrendCluster"."workspaceId" AND wm."userId" = auth.uid()::text));
CREATE POLICY "workspace_members_can_access_trend_feedback" ON "TrendFeedback"
  FOR ALL USING (EXISTS (SELECT 1 FROM "WorkspaceMembership" wm WHERE wm."workspaceId" = "TrendFeedback"."workspaceId" AND wm."userId" = auth.uid()::text));
CREATE POLICY "workspace_members_can_access_trend_post_links" ON "TrendPostLink"
  FOR ALL USING (EXISTS (SELECT 1 FROM "WorkspaceMembership" wm WHERE wm."workspaceId" = "TrendPostLink"."workspaceId" AND wm."userId" = auth.uid()::text));
