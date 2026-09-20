import type { CalendarItem, Competitor, DailyMetric, Post, Trend, User, Workspace, WorkspaceRole } from "@/lib/types";

/**
 * Data access contract. Two implementations exist:
 *  - StaticRepository: in-memory demo dataset (always available, used in Demo Mode / no DB)
 *  - PrismaRepository: PostgreSQL via Prisma (used when DATABASE_URL is configured)
 */
export interface Repository {
  readonly kind: "static" | "prisma";
  getWorkspace(workspaceId: string): Promise<Workspace | null>;
  listPosts(workspaceId: string): Promise<Post[]>;
  getPost(workspaceId: string, postId: string): Promise<Post | null>;
  listMetrics(workspaceId: string): Promise<DailyMetric[]>;
  listTrends(workspaceId: string): Promise<Trend[]>;
  listCompetitors(workspaceId: string): Promise<Competitor[]>;
  addCompetitor(workspaceId: string, competitor: Omit<Competitor, "id" | "workspaceId" | "addedAt">): Promise<Competitor>;
  removeCompetitor(workspaceId: string, competitorId: string): Promise<void>;
  listCalendar(workspaceId: string): Promise<CalendarItem[]>;
  upsertCalendarItem(workspaceId: string, item: CalendarItem): Promise<CalendarItem>;
  upsertCalendarItems(workspaceId: string, items: CalendarItem[]): Promise<CalendarItem[]>;
  deleteCalendarItem(workspaceId: string, itemId: string): Promise<void>;
  upsertUser(user: { id: string; email: string; fullName?: string | null; avatarUrl?: string | null }): Promise<User>;
  getUser(userId: string): Promise<User | null>;
  createWorkspace(userId: string, data: Omit<Workspace, "id">): Promise<Workspace>;
  updateWorkspace(workspaceId: string, data: Partial<Omit<Workspace, "id">>): Promise<Workspace>;
  getUserWorkspaces(userId: string): Promise<Array<{ role: WorkspaceRole; workspace: Workspace }>>;
  getUserMembership(userId: string, workspaceId: string): Promise<WorkspaceRole | null>;
}
