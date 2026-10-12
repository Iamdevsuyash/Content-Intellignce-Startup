-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "generationId" TEXT,
ADD COLUMN     "metricsUpdatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SocialConnection" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "secretEnc" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Publication" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "generationId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "caption" TEXT NOT NULL DEFAULT '',
    "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scheduledFor" TIMESTAMP(3),
    "externalId" TEXT,
    "permalink" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "predictedScore" INTEGER,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Publication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Post_workspaceId_externalId_key" ON "Post"("workspaceId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialConnection_workspaceId_provider_key" ON "SocialConnection"("workspaceId", "provider");

-- CreateIndex
CREATE INDEX "Publication_workspaceId_createdAt_idx" ON "Publication"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "Publication_status_updatedAt_idx" ON "Publication"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "Publication_generationId_idx" ON "Publication"("generationId");

-- AddForeignKey
ALTER TABLE "SocialConnection" ADD CONSTRAINT "SocialConnection_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security. Publications follow the membership rule of the other workspace-scoped tables.
-- SocialConnection holds encrypted provider secrets: RLS on and NO policy, so only the server
-- (service role / direct connection) can read it, never a signed-in browser client.
ALTER TABLE "Publication" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SocialConnection" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workspace_members_can_access_publications" ON "Publication"
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "Publication"."workspaceId"
        AND wm."userId" = auth.uid()::text
    )
  );
