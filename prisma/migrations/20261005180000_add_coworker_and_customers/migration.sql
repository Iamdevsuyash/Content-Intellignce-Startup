-- CreateTable
CREATE TABLE "CoworkerBrief" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'generating',
    "content" JSONB,
    "sources" JSONB NOT NULL DEFAULT '[]',
    "provider" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoworkerBrief_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "consentAt" TIMESTAMP(3),
    "consentNote" TEXT NOT NULL DEFAULT '',
    "accessToken" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerMessage" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdById" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantSettings" (
    "workspaceId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "name" TEXT NOT NULL DEFAULT '',
    "greeting" TEXT NOT NULL DEFAULT '',
    "instructions" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssistantSettings_pkey" PRIMARY KEY ("workspaceId")
);

-- CreateIndex
CREATE INDEX "CoworkerBrief_workspaceId_createdAt_idx" ON "CoworkerBrief"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_accessToken_key" ON "Customer"("accessToken");

-- CreateIndex
CREATE INDEX "Customer_workspaceId_updatedAt_idx" ON "Customer"("workspaceId", "updatedAt");

-- CreateIndex
CREATE INDEX "CustomerMessage_customerId_createdAt_idx" ON "CustomerMessage"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "CustomerMessage_workspaceId_createdAt_idx" ON "CustomerMessage"("workspaceId", "createdAt");

-- AddForeignKey
ALTER TABLE "CoworkerBrief" ADD CONSTRAINT "CoworkerBrief_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerMessage" ADD CONSTRAINT "CustomerMessage_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerMessage" ADD CONSTRAINT "CustomerMessage_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantSettings" ADD CONSTRAINT "AssistantSettings_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security (same membership rule as the other workspace-scoped tables).
-- The customer portal reads through the server (service connection) by secret token only.
ALTER TABLE "CoworkerBrief" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Customer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomerMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AssistantSettings" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workspace_members_can_access_briefs" ON "CoworkerBrief"
  FOR ALL USING (EXISTS (SELECT 1 FROM "WorkspaceMembership" wm WHERE wm."workspaceId" = "CoworkerBrief"."workspaceId" AND wm."userId" = auth.uid()::text));

CREATE POLICY "workspace_members_can_access_customers" ON "Customer"
  FOR ALL USING (EXISTS (SELECT 1 FROM "WorkspaceMembership" wm WHERE wm."workspaceId" = "Customer"."workspaceId" AND wm."userId" = auth.uid()::text));

CREATE POLICY "workspace_members_can_access_customer_messages" ON "CustomerMessage"
  FOR ALL USING (EXISTS (SELECT 1 FROM "WorkspaceMembership" wm WHERE wm."workspaceId" = "CustomerMessage"."workspaceId" AND wm."userId" = auth.uid()::text));

CREATE POLICY "workspace_members_can_access_assistant_settings" ON "AssistantSettings"
  FOR ALL USING (EXISTS (SELECT 1 FROM "WorkspaceMembership" wm WHERE wm."workspaceId" = "AssistantSettings"."workspaceId" AND wm."userId" = auth.uid()::text));
