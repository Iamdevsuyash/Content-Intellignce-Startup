-- Service area per workspace (PIN, state, city, locality, customer languages) for local trends.
-- Additive; Workspace.location is untouched.
CREATE TABLE "WorkspaceLocation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT true,
    "countryCode" TEXT NOT NULL DEFAULT 'IN',
    "stateCode" TEXT NOT NULL,
    "stateName" TEXT NOT NULL,
    "district" TEXT,
    "city" TEXT NOT NULL,
    "cityCanonical" TEXT NOT NULL,
    "locality" TEXT,
    "pincode" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "geoSource" TEXT NOT NULL DEFAULT 'manual',
    "customerLanguages" TEXT[],
    "serviceRadiusKm" INTEGER NOT NULL DEFAULT 10,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceLocation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WorkspaceLocation_workspaceId_isPrimary_idx" ON "WorkspaceLocation"("workspaceId", "isPrimary");

ALTER TABLE "WorkspaceLocation" ADD CONSTRAINT "WorkspaceLocation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkspaceLocation" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workspace_members_can_access_workspace_locations" ON "WorkspaceLocation"
  FOR ALL USING (EXISTS (SELECT 1 FROM "WorkspaceMembership" wm WHERE wm."workspaceId" = "WorkspaceLocation"."workspaceId" AND wm."userId" = auth.uid()::text));
