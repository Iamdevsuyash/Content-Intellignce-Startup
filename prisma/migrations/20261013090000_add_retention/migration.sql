-- CreateTable
CREATE TABLE "RetentionContact" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "treatment" TEXT NOT NULL DEFAULT '',
    "lastVisitOn" TEXT,
    "recallAfterDays" INTEGER,
    "followUpOn" TEXT,
    "appointmentAt" TIMESTAMP(3),
    "consent" TEXT NOT NULL DEFAULT 'unknown',
    "optedOutAt" TIMESTAMP(3),
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RetentionContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RetentionOutreach" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'whatsapp-link',
    "language" TEXT NOT NULL DEFAULT 'en',
    "message" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RetentionOutreach_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RetentionContact_workspaceId_followUpOn_idx" ON "RetentionContact"("workspaceId", "followUpOn");

-- CreateIndex
CREATE INDEX "RetentionContact_workspaceId_appointmentAt_idx" ON "RetentionContact"("workspaceId", "appointmentAt");

-- CreateIndex
CREATE UNIQUE INDEX "RetentionContact_workspaceId_phone_key" ON "RetentionContact"("workspaceId", "phone");

-- CreateIndex
CREATE INDEX "RetentionOutreach_workspaceId_createdAt_idx" ON "RetentionOutreach"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "RetentionOutreach_contactId_kind_createdAt_idx" ON "RetentionOutreach"("contactId", "kind", "createdAt");

-- AddForeignKey
ALTER TABLE "RetentionContact" ADD CONSTRAINT "RetentionContact_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetentionOutreach" ADD CONSTRAINT "RetentionOutreach_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "RetentionContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security. Patient contact data is read and written only by the server (the Prisma
-- connection); RLS on with no policy keeps it out of reach of the public Supabase API.
ALTER TABLE "RetentionContact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RetentionOutreach" ENABLE ROW LEVEL SECURITY;
