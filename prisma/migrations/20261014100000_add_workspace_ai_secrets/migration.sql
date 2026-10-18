-- CreateTable
CREATE TABLE "WorkspaceAiSecret" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "secretEnc" TEXT NOT NULL,
    "last4" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceAiSecret_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceAiSecret_workspaceId_provider_key" ON "WorkspaceAiSecret"("workspaceId", "provider");

-- AddForeignKey
ALTER TABLE "WorkspaceAiSecret" ADD CONSTRAINT "WorkspaceAiSecret_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security. WorkspaceAiSecret holds encrypted AI provider keys: RLS on and NO policy, so
-- only the server (service role / direct connection) can read it, never a signed-in browser client.
ALTER TABLE "WorkspaceAiSecret" ENABLE ROW LEVEL SECURITY;
