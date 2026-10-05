-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "bodyFont" TEXT NOT NULL DEFAULT 'Inter',
ADD COLUMN     "brandColors" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "brandGuidelines" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "goals" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "headingFont" TEXT NOT NULL DEFAULT 'Poppins',
ADD COLUMN     "language" TEXT NOT NULL DEFAULT 'English',
ADD COLUMN     "logoAssetId" TEXT,
ADD COLUMN     "services" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "targetAudience" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "tone" TEXT NOT NULL DEFAULT 'friendly',
ADD COLUMN     "usp" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'upload',
    "storagePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "bytes" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT NOT NULL DEFAULT '',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "attribution" TEXT,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentGeneration" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "createdById" TEXT,
    "parentId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "format" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "currentStage" TEXT,
    "stages" JSONB NOT NULL DEFAULT '{}',
    "outputAssetId" TEXT,
    "error" TEXT,
    "costUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ContentGeneration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Asset_workspaceId_type_idx" ON "Asset"("workspaceId", "type");

-- CreateIndex
CREATE INDEX "ContentGeneration_workspaceId_createdAt_idx" ON "ContentGeneration"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "ContentGeneration_status_updatedAt_idx" ON "ContentGeneration"("status", "updatedAt");

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentGeneration" ADD CONSTRAINT "ContentGeneration_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security (same membership rule as the other workspace-scoped tables)
ALTER TABLE "Asset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ContentGeneration" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workspace_members_can_access_assets" ON "Asset"
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "Asset"."workspaceId"
        AND wm."userId" = auth.uid()::text
    )
  );

CREATE POLICY "workspace_members_can_access_generations" ON "ContentGeneration"
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "ContentGeneration"."workspaceId"
        AND wm."userId" = auth.uid()::text
    )
  );
