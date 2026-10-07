-- CreateTable
CREATE TABLE "TrendScan" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "location" TEXT NOT NULL,
    "content" JSONB,
    "provider" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrendScan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrendScan_workspaceId_createdAt_idx" ON "TrendScan"("workspaceId", "createdAt");

-- AddForeignKey
ALTER TABLE "TrendScan" ADD CONSTRAINT "TrendScan_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security (same membership rule as the other workspace-scoped tables).
ALTER TABLE "TrendScan" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workspace_members_can_access_trend_scans" ON "TrendScan"
  FOR ALL USING (EXISTS (SELECT 1 FROM "WorkspaceMembership" wm WHERE wm."workspaceId" = "TrendScan"."workspaceId" AND wm."userId" = auth.uid()::text));
