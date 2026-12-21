-- CreateTable
CREATE TABLE "WaLink" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "generationId" TEXT,
    "label" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "lastClickAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WaLink_code_key" ON "WaLink"("code");

-- CreateIndex
CREATE INDEX "WaLink_workspaceId_createdAt_idx" ON "WaLink"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WaLink_workspaceId_generationId_key" ON "WaLink"("workspaceId", "generationId");

-- AddForeignKey
ALTER TABLE "WaLink" ADD CONSTRAINT "WaLink_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security, as on every table: on, with no policy. Prisma connects as the table owner and
-- bypasses it; the anon/authenticated roles PostgREST uses can read and write nothing here.
ALTER TABLE "WaLink" ENABLE ROW LEVEL SECURITY;
