import { DEMO_WORKSPACE_ID, getDemoDataset } from "@/lib/demo/seed";
import {
  DEFAULT_BRAND,
  type Asset,
  type AssetInput,
  type AssetType,
  type AssetUpdate,
  type CalendarItem,
  type Competitor,
  type ContentGeneration,
  type GenerationCreate,
  type GenerationUpdate,
  type User,
  type Workspace,
  type WorkspaceInput,
  type WorkspaceRole,
  type WorkspaceUpdate,
} from "@/lib/types";
import type { Repository } from "./repository";

/**
 * In-memory repository backed by the deterministic demo dataset.
 * Mutations (calendar, competitors) live in module memory for the life of the server process,
 * which is sufficient for Demo Mode. Client components additionally mirror them in localStorage.
 */
export class StaticRepository implements Repository {
  readonly kind = "static" as const;
  private calendarOverrides = new Map<string, CalendarItem[]>();
  private competitorOverrides = new Map<string, Competitor[]>();
  private workspaceStore = new Map<string, Workspace>();
  private userStore = new Map<string, User>();
  private userWorkspaces = new Map<string, Array<{ role: WorkspaceRole; workspace: Workspace }>>();
  private assets = new Map<string, Asset[]>();
  private generations = new Map<string, ContentGeneration[]>();
  private idCounter = 0;

  private ds() {
    return getDemoDataset();
  }

  async getWorkspace(workspaceId: string) {
    if (workspaceId === DEMO_WORKSPACE_ID) return this.ds().workspace;
    return this.workspaceStore.get(workspaceId) ?? null;
  }
  async listPosts() {
    return this.ds().posts;
  }
  async getPost(_ws: string, postId: string) {
    return this.ds().posts.find((p) => p.id === postId) ?? null;
  }
  async listMetrics() {
    return this.ds().metrics;
  }
  async listTrends() {
    return this.ds().trends;
  }
  async listCompetitors(workspaceId: string) {
    return this.competitorOverrides.get(workspaceId) ?? this.ds().competitors;
  }
  async addCompetitor(workspaceId: string, competitor: Omit<Competitor, "id" | "workspaceId" | "addedAt">) {
    const list = await this.listCompetitors(workspaceId);
    const created: Competitor = { ...competitor, id: `comp_${Date.now()}_${++this.idCounter}`, workspaceId, addedAt: new Date().toISOString().slice(0, 10) };
    this.competitorOverrides.set(workspaceId, [...list, created]);
    return created;
  }
  async removeCompetitor(workspaceId: string, competitorId: string) {
    const list = await this.listCompetitors(workspaceId);
    this.competitorOverrides.set(workspaceId, list.filter((c) => c.id !== competitorId));
  }
  async listCalendar(workspaceId: string) {
    return this.calendarOverrides.get(workspaceId) ?? this.ds().calendar;
  }
  async upsertCalendarItem(workspaceId: string, item: CalendarItem) {
    const list = await this.listCalendar(workspaceId);
    const idx = list.findIndex((i) => i.id === item.id);
    const next = idx >= 0 ? list.map((i) => (i.id === item.id ? item : i)) : [...list, item];
    this.calendarOverrides.set(workspaceId, next);
    return item;
  }
  async upsertCalendarItems(workspaceId: string, items: CalendarItem[]) {
    for (const item of items) await this.upsertCalendarItem(workspaceId, item);
    return items;
  }
  async deleteCalendarItem(workspaceId: string, itemId: string) {
    const list = await this.listCalendar(workspaceId);
    this.calendarOverrides.set(workspaceId, list.filter((i) => i.id !== itemId));
  }

  async upsertUser(user: { id: string; email: string; fullName?: string | null; avatarUrl?: string | null; emailVerified?: boolean }): Promise<User> {
    const existing = this.userStore.get(user.id);
    const now = new Date().toISOString();
    const updated: User = {
      id: user.id,
      email: user.email,
      fullName: user.fullName ?? existing?.fullName ?? null,
      avatarUrl: user.avatarUrl ?? existing?.avatarUrl ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.userStore.set(user.id, updated);
    return updated;
  }

  async getUser(userId: string): Promise<User | null> {
    return this.userStore.get(userId) ?? null;
  }

  async createWorkspace(userId: string, data: WorkspaceInput): Promise<Workspace> {
    const id = `ws_${Date.now()}_${++this.idCounter}`;
    const ws: Workspace = { id, ...data, brand: { ...DEFAULT_BRAND, ...data.brand } };
    this.workspaceStore.set(id, ws);
    const list = this.userWorkspaces.get(userId) ?? [];
    list.push({ role: "OWNER", workspace: ws });
    this.userWorkspaces.set(userId, list);
    return ws;
  }

  async updateWorkspace(workspaceId: string, data: WorkspaceUpdate): Promise<Workspace> {
    const existing = await this.getWorkspace(workspaceId);
    if (!existing) throw new Error(`Workspace ${workspaceId} not found`);
    const updated: Workspace = { ...existing, ...data, brand: { ...existing.brand, ...data.brand } };
    this.workspaceStore.set(workspaceId, updated);
    return updated;
  }

  async getUserWorkspaces(userId: string): Promise<Array<{ role: WorkspaceRole; workspace: Workspace }>> {
    return this.userWorkspaces.get(userId) ?? [];
  }

  async getUserMembership(userId: string, workspaceId: string): Promise<WorkspaceRole | null> {
    const list = this.userWorkspaces.get(userId) ?? [];
    const found = list.find((m) => m.workspace.id === workspaceId);
    return found?.role ?? null;
  }
  async listAssets(workspaceId: string, filter?: { type?: AssetType }): Promise<Asset[]> {
    const list = this.assets.get(workspaceId) ?? [];
    return list.filter((a) => !filter?.type || a.type === filter.type);
  }

  async getAsset(workspaceId: string, assetId: string): Promise<Asset | null> {
    return (this.assets.get(workspaceId) ?? []).find((a) => a.id === assetId) ?? null;
  }

  async createAsset(workspaceId: string, data: AssetInput): Promise<Asset> {
    const created: Asset = {
      ...data,
      id: `asset_${Date.now()}_${++this.idCounter}`,
      workspaceId,
      usageCount: 0,
      lastUsedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.assets.set(workspaceId, [created, ...(this.assets.get(workspaceId) ?? [])]);
    return created;
  }

  async updateAsset(workspaceId: string, assetId: string, data: AssetUpdate): Promise<Asset | null> {
    const existing = await this.getAsset(workspaceId, assetId);
    if (!existing) return null;
    const updated = { ...existing, ...data };
    this.assets.set(workspaceId, (this.assets.get(workspaceId) ?? []).map((a) => (a.id === assetId ? updated : a)));
    return updated;
  }

  async deleteAsset(workspaceId: string, assetId: string) {
    this.assets.set(workspaceId, (this.assets.get(workspaceId) ?? []).filter((a) => a.id !== assetId));
  }

  async markAssetsUsed(workspaceId: string, assetIds: string[]) {
    const now = new Date().toISOString();
    this.assets.set(
      workspaceId,
      (this.assets.get(workspaceId) ?? []).map((a) => (assetIds.includes(a.id) ? { ...a, usageCount: a.usageCount + 1, lastUsedAt: now } : a)),
    );
  }

  async createGeneration(workspaceId: string, data: GenerationCreate): Promise<ContentGeneration> {
    const now = new Date().toISOString();
    const created: ContentGeneration = {
      id: `gen_${Date.now()}_${++this.idCounter}`,
      workspaceId,
      createdById: data.createdById ?? null,
      parentId: data.parentId ?? null,
      version: data.version ?? 1,
      format: data.format,
      input: data.input,
      status: "queued",
      currentStage: null,
      stages: data.stages ?? {},
      outputAssetId: null,
      error: null,
      costUsd: 0,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };
    this.generations.set(workspaceId, [created, ...(this.generations.get(workspaceId) ?? [])]);
    return created;
  }

  async getGeneration(workspaceId: string, generationId: string): Promise<ContentGeneration | null> {
    return (this.generations.get(workspaceId) ?? []).find((g) => g.id === generationId) ?? null;
  }

  async listGenerations(workspaceId: string, options?: { limit?: number }): Promise<ContentGeneration[]> {
    return (this.generations.get(workspaceId) ?? []).slice(0, options?.limit ?? 50);
  }

  async updateGeneration(workspaceId: string, generationId: string, data: GenerationUpdate): Promise<ContentGeneration | null> {
    const existing = await this.getGeneration(workspaceId, generationId);
    if (!existing) return null;
    const updated: ContentGeneration = { ...existing, ...data, updatedAt: new Date().toISOString() };
    this.generations.set(workspaceId, (this.generations.get(workspaceId) ?? []).map((g) => (g.id === generationId ? updated : g)));
    return updated;
  }
}
