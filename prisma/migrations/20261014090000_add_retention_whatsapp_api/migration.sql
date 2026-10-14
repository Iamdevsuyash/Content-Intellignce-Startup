-- AlterTable: outreach rows now also log WhatsApp Business API sends (retention phase 1).
-- Existing rows are phase 0 "opened a wa.me link" records and keep status 'opened'.
ALTER TABLE "RetentionOutreach" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'opened',
ADD COLUMN "provider" TEXT,
ADD COLUMN "providerMessageId" TEXT,
ADD COLUMN "error" TEXT,
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex: delivery callbacks find their row by the provider's message id.
CREATE UNIQUE INDEX "RetentionOutreach_providerMessageId_key" ON "RetentionOutreach"("providerMessageId");

-- CreateIndex: an inbound STOP is matched to contacts by phone number across workspaces.
CREATE INDEX "RetentionContact_phone_idx" ON "RetentionContact"("phone");

-- Row Level Security. No new tables, so nothing new to enable; this restates the retention
-- migration's rule (patient data is read and written only by the server, RLS on with no policy)
-- and is a no-op when it is already on.
ALTER TABLE "RetentionContact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RetentionOutreach" ENABLE ROW LEVEL SECURITY;
