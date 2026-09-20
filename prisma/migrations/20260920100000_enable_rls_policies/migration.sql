-- Enable Row Level Security on all core tables
ALTER TABLE "Workspace" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WorkspaceMembership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Post" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DailyMetric" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Trend" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Competitor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CompetitorPost" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CalendarItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ChatMessage" ENABLE ROW LEVEL SECURITY;

-- User policies
CREATE POLICY "users_can_select_own_profile" ON "User"
  FOR SELECT USING (auth.uid()::text = id);

CREATE POLICY "users_can_update_own_profile" ON "User"
  FOR UPDATE USING (auth.uid()::text = id);

-- Workspace policies
CREATE POLICY "workspace_members_can_select" ON "Workspace"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "Workspace".id
        AND wm."userId" = auth.uid()::text
    )
  );

CREATE POLICY "workspace_owners_can_update" ON "Workspace"
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "Workspace".id
        AND wm."userId" = auth.uid()::text
        AND wm.role = 'OWNER'
    )
  );

CREATE POLICY "authenticated_users_can_create_workspace" ON "Workspace"
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

-- WorkspaceMembership policies
CREATE POLICY "workspace_members_can_view_memberships" ON "WorkspaceMembership"
  FOR SELECT USING (
    "userId" = auth.uid()::text OR
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "WorkspaceMembership"."workspaceId"
        AND wm."userId" = auth.uid()::text
    )
  );

CREATE POLICY "workspace_owners_can_manage_memberships" ON "WorkspaceMembership"
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "WorkspaceMembership"."workspaceId"
        AND wm."userId" = auth.uid()::text
        AND wm.role = 'OWNER'
    )
  );

-- Post policies
CREATE POLICY "workspace_members_can_access_posts" ON "Post"
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "Post"."workspaceId"
        AND wm."userId" = auth.uid()::text
    )
  );

-- DailyMetric policies
CREATE POLICY "workspace_members_can_access_metrics" ON "DailyMetric"
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "DailyMetric"."workspaceId"
        AND wm."userId" = auth.uid()::text
    )
  );

-- Trend policies (global trends have workspaceId IS NULL)
CREATE POLICY "workspace_members_can_select_trends" ON "Trend"
  FOR SELECT USING (
    "workspaceId" IS NULL OR
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "Trend"."workspaceId"
        AND wm."userId" = auth.uid()::text
    )
  );

CREATE POLICY "workspace_members_can_manage_trends" ON "Trend"
  FOR ALL USING (
    "workspaceId" IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "Trend"."workspaceId"
        AND wm."userId" = auth.uid()::text
        AND wm.role IN ('OWNER', 'MEMBER')
    )
  );

-- Competitor policies
CREATE POLICY "workspace_members_can_access_competitors" ON "Competitor"
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "Competitor"."workspaceId"
        AND wm."userId" = auth.uid()::text
    )
  );

-- CompetitorPost policies
CREATE POLICY "workspace_members_can_access_competitor_posts" ON "CompetitorPost"
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM "Competitor" c
      JOIN "WorkspaceMembership" wm ON wm."workspaceId" = c."workspaceId"
      WHERE c.id = "CompetitorPost"."competitorId"
        AND wm."userId" = auth.uid()::text
    )
  );

-- CalendarItem policies
CREATE POLICY "workspace_members_can_access_calendar" ON "CalendarItem"
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "CalendarItem"."workspaceId"
        AND wm."userId" = auth.uid()::text
    )
  );

-- ChatMessage policies
CREATE POLICY "workspace_members_can_access_chat" ON "ChatMessage"
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM "WorkspaceMembership" wm
      WHERE wm."workspaceId" = "ChatMessage"."workspaceId"
        AND wm."userId" = auth.uid()::text
    )
  );
