import type {
  Asset,
  AssetInput,
  AssetType,
  AssetUpdate,
  CalendarItem,
  Competitor,
  ContentGeneration,
  DailyMetric,
  GenerationCreate,
  GenerationUpdate,
  Post,
  Trend,
  User,
  Workspace,
  WorkspaceInput,
  WorkspaceRole,
  WorkspaceUpdate,
} from "@/lib/types";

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
  /**
   * Sync the signed-in auth user. `emailVerified` lets an existing row with the same email but an
   * older id (the auth account was deleted and recreated) be moved to the new id.
   */
  upsertUser(user: { id: string; email: string; fullName?: string | null; avatarUrl?: string | null; emailVerified?: boolean }): Promise<User>;
  getUser(userId: string): Promise<User | null>;
  createWorkspace(userId: string, data: WorkspaceInput): Promise<Workspace>;
  updateWorkspace(workspaceId: string, data: WorkspaceUpdate): Promise<Workspace>;
  getUserWorkspaces(userId: string): Promise<Array<{ role: WorkspaceRole; workspace: Workspace }>>;
  getUserMembership(userId: string, workspaceId: string): Promise<WorkspaceRole | null>;

  // Assets — every method is scoped to the workspace; a foreign id behaves as "not found".
  listAssets(workspaceId: string, filter?: { type?: AssetType }): Promise<Asset[]>;
  getAsset(workspaceId: string, assetId: string): Promise<Asset | null>;
  createAsset(workspaceId: string, data: AssetInput): Promise<Asset>;
  updateAsset(workspaceId: string, assetId: string, data: AssetUpdate): Promise<Asset | null>;
  deleteAsset(workspaceId: string, assetId: string): Promise<void>;
  /** Increments usageCount and sets lastUsedAt for each asset. */
  markAssetsUsed(workspaceId: string, assetIds: string[]): Promise<void>;

  // Content generations
  createGeneration(workspaceId: string, data: GenerationCreate): Promise<ContentGeneration>;
  getGeneration(workspaceId: string, generationId: string): Promise<ContentGeneration | null>;
  listGenerations(workspaceId: string, options?: { limit?: number }): Promise<ContentGeneration[]>;
  updateGeneration(workspaceId: string, generationId: string, data: GenerationUpdate): Promise<ContentGeneration | null>;
}
