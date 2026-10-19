-- CreateTable
CREATE TABLE "WaAccount" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "wabaId" TEXT NOT NULL,
    "phoneNumberId" TEXT NOT NULL,
    "displayPhone" TEXT NOT NULL DEFAULT '',
    "verifiedName" TEXT NOT NULL DEFAULT '',
    "qualityRating" TEXT,
    "secretEnc" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'connected',
    "templatesSyncedAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaContact" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "consentStatus" TEXT NOT NULL DEFAULT 'unknown',
    "consentAt" TIMESTAMP(3),
    "consentSource" TEXT NOT NULL DEFAULT '',
    "optedOutAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaTemplate" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "headerFormat" TEXT NOT NULL DEFAULT 'NONE',
    "headerText" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "footer" TEXT NOT NULL DEFAULT '',
    "bodyVariables" INTEGER NOT NULL DEFAULT 0,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaCampaign" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "variables" JSONB NOT NULL DEFAULT '[]',
    "mediaUrl" TEXT,
    "audience" JSONB NOT NULL DEFAULT '{"type":"all"}',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "scheduledFor" TIMESTAMP(3),
    "launchedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "estimatedCost" DOUBLE PRECISION,
    "costCurrency" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaCampaignRecipient" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "providerMessageId" TEXT,
    "providerResponse" JSONB,
    "errorCode" TEXT,
    "error" TEXT,
    "outcomeUnknown" BOOLEAN NOT NULL DEFAULT false,
    "billable" BOOLEAN,
    "pricingCategory" TEXT,
    "submittedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaCampaignRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaAuditLog" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WaAccount_workspaceId_key" ON "WaAccount"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "WaAccount_phoneNumberId_key" ON "WaAccount"("phoneNumberId");

-- CreateIndex
CREATE INDEX "WaContact_workspaceId_consentStatus_idx" ON "WaContact"("workspaceId", "consentStatus");

-- CreateIndex
CREATE UNIQUE INDEX "WaContact_workspaceId_phone_key" ON "WaContact"("workspaceId", "phone");

-- CreateIndex
CREATE INDEX "WaTemplate_workspaceId_status_idx" ON "WaTemplate"("workspaceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "WaTemplate_workspaceId_name_language_key" ON "WaTemplate"("workspaceId", "name", "language");

-- CreateIndex
CREATE INDEX "WaCampaign_workspaceId_createdAt_idx" ON "WaCampaign"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "WaCampaign_status_scheduledFor_idx" ON "WaCampaign"("status", "scheduledFor");

-- CreateIndex
CREATE UNIQUE INDEX "WaCampaignRecipient_providerMessageId_key" ON "WaCampaignRecipient"("providerMessageId");

-- CreateIndex
CREATE INDEX "WaCampaignRecipient_workspaceId_campaignId_status_idx" ON "WaCampaignRecipient"("workspaceId", "campaignId", "status");

-- CreateIndex
CREATE INDEX "WaCampaignRecipient_status_nextAttemptAt_idx" ON "WaCampaignRecipient"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "WaCampaignRecipient_campaignId_contactId_key" ON "WaCampaignRecipient"("campaignId", "contactId");

-- CreateIndex
CREATE INDEX "WaAuditLog_workspaceId_createdAt_idx" ON "WaAuditLog"("workspaceId", "createdAt");

-- AddForeignKey
ALTER TABLE "WaAccount" ADD CONSTRAINT "WaAccount_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaContact" ADD CONSTRAINT "WaContact_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaTemplate" ADD CONSTRAINT "WaTemplate_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaCampaign" ADD CONSTRAINT "WaCampaign_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaCampaign" ADD CONSTRAINT "WaCampaign_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "WaTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaCampaignRecipient" ADD CONSTRAINT "WaCampaignRecipient_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "WaCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaCampaignRecipient" ADD CONSTRAINT "WaCampaignRecipient_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "WaContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaAuditLog" ADD CONSTRAINT "WaAuditLog_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security. Customer contacts, tokens and message logs are read and written only by the
-- server (the Prisma connection); RLS on with no policy keeps them out of reach of the public Supabase API.
ALTER TABLE "WaAccount" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WaContact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WaTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WaCampaign" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WaCampaignRecipient" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WaAuditLog" ENABLE ROW LEVEL SECURITY;
