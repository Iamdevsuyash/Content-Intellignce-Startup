import { DEMO_WORKSPACE_ID, getDemoDataset } from "@/lib/demo/seed";
import type { CalendarItem, Competitor, User, Workspace, WorkspaceRole } from "@/lib/types";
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

  async upsertUser(user: { id: string; email: string; fullName?: string | null; avatarUrl?: string | null }): Promise<User> {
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

  async createWorkspace(userId: string, data: Omit<Workspace, "id">): Promise<Workspace> {
    const id = `ws_${Date.now()}_${++this.idCounter}`;
    const ws: Workspace = { id, ...data };
    this.workspaceStore.set(id, ws);
    const list = this.userWorkspaces.get(userId) ?? [];
    list.push({ role: "OWNER", workspace: ws });
    this.userWorkspaces.set(userId, list);
    return ws;
  }

  async updateWorkspace(workspaceId: string, data: Partial<Omit<Workspace, "id">>): Promise<Workspace> {
    const existing = await this.getWorkspace(workspaceId);
    if (!existing) throw new Error(`Workspace ${workspaceId} not found`);
    const updated: Workspace = { ...existing, ...data };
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
}
