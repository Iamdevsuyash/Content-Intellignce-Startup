import { DEMO_WORKSPACE_ID, getDemoDataset } from "@/lib/demo/seed";
import { mergeDetails } from "@/lib/workspace/details";
import {
  DEFAULT_BRAND,
  DEFAULT_DETAILS,
  type Asset,
  type AssetInput,
  type AssetType,
  type AssetUpdate,
  type CalendarItem,
  type Competitor,
  type ContentGeneration,
  type DailyMetric,
  type GenerationCreate,
  type GenerationUpdate,
  type LiveTrendInput,
  type Post,
  type Publication,
  type PublicationCreate,
  type PublicationUpdate,
  type SocialConnection,
  type SocialConnectionRecord,
  type WorkspaceAiSecret,
  type WorkspaceAiSecretRecord,
  type Trend,
  type TrendSignal,
  type TrendSignalInput,
  type TrendSignalSource,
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
  private publications = new Map<string, Publication[]>();
  private connections = new Map<string, SocialConnectionRecord[]>();
  private aiSecrets = new Map<string, WorkspaceAiSecretRecord[]>();
  private publishedPosts = new Map<string, Post[]>();
  private dailyMetrics = new Map<string, Map<string, DailyMetric>>();
  private trendSignals: TrendSignal[] = [];
  private liveTrends = new Map<string, Trend[]>();
  private idCounter = 0;

  private ds() {
    return getDemoDataset();
  }

  async getWorkspace(workspaceId: string) {
    if (workspaceId === DEMO_WORKSPACE_ID) return this.ds().workspace;
    return this.workspaceStore.get(workspaceId) ?? null;
  }
  async listPosts(workspaceId?: string) {
    return [...this.ds().posts, ...(workspaceId ? (this.publishedPosts.get(workspaceId) ?? []) : [])];
  }
  async getPost(workspaceId: string, postId: string) {
    return (await this.listPosts(workspaceId)).find((p) => p.id === postId) ?? null;
  }
  async listMetrics(workspaceId?: string) {
    // Snapshots a workspace wrote sit on top of the demo series (which every demo-mode workspace shows until it has any).
    const own = workspaceId ? this.dailyMetrics.get(workspaceId) : undefined;
    if (!own) return this.ds().metrics;
    const merged = new Map((workspaceId === DEMO_WORKSPACE_ID ? this.ds().metrics : []).map((m) => [m.date, m]));
    for (const m of own.values()) merged.set(m.date, m);
    return [...merged.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  async upsertDailyMetrics(workspaceId: string, rows: DailyMetric[]) {
    const own = this.dailyMetrics.get(workspaceId) ?? new Map<string, DailyMetric>();
    for (const m of rows) own.set(m.date, { ...m });
    this.dailyMetrics.set(workspaceId, own);
    return rows.length;
  }
  async listTrends(workspaceId: string) {
    const now = new Date().toISOString();
    const live = (this.liveTrends.get(workspaceId) ?? []).filter((t) => !t.expiresAt || t.expiresAt > now);
    return [...live, ...this.ds().trends].sort((a, b) => b.opportunityScore - a.opportunityScore);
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
    const ws: Workspace = { id, ...data, brand: { ...DEFAULT_BRAND, ...data.brand }, details: mergeDetails(structuredClone(DEFAULT_DETAILS), data.details) };
    this.workspaceStore.set(id, ws);
    const list = this.userWorkspaces.get(userId) ?? [];
    list.push({ role: "OWNER", workspace: ws });
    this.userWorkspaces.set(userId, list);
    return ws;
  }

  async updateWorkspace(workspaceId: string, data: WorkspaceUpdate): Promise<Workspace> {
    const existing = await this.getWorkspace(workspaceId);
    if (!existing) throw new Error(`Workspace ${workspaceId} not found`);
    const updated: Workspace = { ...existing, ...data, brand: { ...existing.brand, ...data.brand }, details: mergeDetails(existing.details, data.details) };
    this.workspaceStore.set(workspaceId, updated);
    return updated;
  }

  async getUserWorkspaces(userId: string): Promise<Array<{ role: WorkspaceRole; workspace: Workspace }>> {
    // Read each workspace afresh: the list holds the object from creation, which updates replace.
    return (this.userWorkspaces.get(userId) ?? []).map((m) => ({ role: m.role, workspace: this.workspaceStore.get(m.workspace.id) ?? m.workspace }));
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
      durationSec: data.durationSec ?? null,
      posterPath: data.posterPath ?? null,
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

  async listTrendSignals(filter: { regions?: string[]; source?: TrendSignalSource; seenSince?: Date }): Promise<TrendSignal[]> {
    const since = filter.seenSince?.toISOString();
    return this.trendSignals.filter(
      (s) => (!filter.regions || filter.regions.includes(s.region)) && (!filter.source || s.source === filter.source) && (!since || s.lastSeenAt >= since),
    );
  }

  async recordTrendSignals(signals: TrendSignalInput[], observedAt: Date) {
    const at = observedAt.toISOString();
    let created = 0;
    let updated = 0;
    for (const input of signals) {
      const existing = this.trendSignals.find((s) => s.source === input.source && s.key === input.key && s.region === input.region);
      if (existing) {
        Object.assign(existing, { ...input, lastSeenAt: at, seenCount: existing.seenCount + 1 });
        existing.observations.push({ observedAt: at, traffic: input.traffic });
        updated++;
      } else {
        this.trendSignals.push({ ...input, id: `sig_${Date.now()}_${++this.idCounter}`, firstSeenAt: at, lastSeenAt: at, seenCount: 1, observations: [{ observedAt: at, traffic: input.traffic }] });
        created++;
      }
    }
    return { created, updated };
  }

  async pruneTrendSignals(cutoff: Date) {
    const at = cutoff.toISOString();
    const today = new Date().toISOString().slice(0, 10);
    const before = this.trendSignals.length;
    this.trendSignals = this.trendSignals.filter((s) => s.lastSeenAt >= at || (s.eventDate != null && s.eventDate >= today));
    for (const s of this.trendSignals) s.observations = s.observations.filter((o) => o.observedAt >= at);
    return before - this.trendSignals.length;
  }

  async listAllWorkspaces(): Promise<Workspace[]> {
    return [this.ds().workspace, ...this.workspaceStore.values()];
  }

  async replaceLiveTrends(workspaceId: string, trends: LiveTrendInput[]) {
    this.liveTrends.set(
      workspaceId,
      trends.map((t) => ({ ...t, id: `live_${Date.now()}_${++this.idCounter}`, origin: "live" as const })),
    );
  }

  /* ---------------------------------- publishing ---------------------------------- */

  async listPublications(workspaceId: string, filter: { generationId?: string; limit?: number } = {}) {
    const list = (this.publications.get(workspaceId) ?? []).filter((p) => !filter.generationId || p.generationId === filter.generationId);
    return list.slice(0, filter.limit ?? 100);
  }
  async getPublication(workspaceId: string, publicationId: string) {
    return (this.publications.get(workspaceId) ?? []).find((p) => p.id === publicationId) ?? null;
  }
  async createPublication(workspaceId: string, data: PublicationCreate): Promise<Publication> {
    const now = new Date().toISOString();
    const created: Publication = {
      id: `pub_${Date.now()}_${++this.idCounter}`,
      workspaceId,
      generationId: data.generationId,
      assetId: data.assetId,
      platform: data.platform,
      provider: data.provider,
      status: "queued",
      caption: data.caption,
      hashtags: data.hashtags,
      scheduledFor: data.scheduledFor ?? null,
      externalId: null,
      permalink: null,
      attempts: 0,
      error: null,
      predictedScore: data.predictedScore ?? null,
      publishedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.publications.set(workspaceId, [created, ...(this.publications.get(workspaceId) ?? [])]);
    return created;
  }
  async updatePublication(workspaceId: string, publicationId: string, data: PublicationUpdate) {
    const existing = await this.getPublication(workspaceId, publicationId);
    if (!existing) return null;
    const updated: Publication = { ...existing, ...data, updatedAt: new Date().toISOString() };
    this.publications.set(
      workspaceId,
      (this.publications.get(workspaceId) ?? []).map((p) => (p.id === publicationId ? updated : p)),
    );
    return updated;
  }
  async listPublicationsToSync(since: Date) {
    return [...this.publications.values()].flat().filter((p) => (p.status === "published" || p.status === "scheduled") && p.externalId && new Date(p.createdAt) >= since);
  }

  /** The connection as the browser may see it: no secret. */
  private static safeConnection(c: SocialConnectionRecord): SocialConnection {
    return { id: c.id, workspaceId: c.workspaceId, provider: c.provider, label: c.label, status: c.status, createdAt: c.createdAt };
  }
  async listSocialConnections(workspaceId: string) {
    return (this.connections.get(workspaceId) ?? []).map(StaticRepository.safeConnection);
  }
  async getSocialConnection(workspaceId: string, provider: string) {
    return (this.connections.get(workspaceId) ?? []).find((c) => c.provider === provider) ?? null;
  }
  async saveSocialConnection(workspaceId: string, data: { provider: string; label: string; secretEnc: string }) {
    const record: SocialConnectionRecord = { id: `conn_${Date.now()}_${++this.idCounter}`, workspaceId, provider: data.provider, label: data.label, secretEnc: data.secretEnc, status: "active", createdAt: new Date().toISOString() };
    this.connections.set(workspaceId, [record, ...(this.connections.get(workspaceId) ?? []).filter((c) => c.provider !== data.provider)]);
    return StaticRepository.safeConnection(record);
  }
  async deleteSocialConnection(workspaceId: string, provider: string) {
    this.connections.set(workspaceId, (this.connections.get(workspaceId) ?? []).filter((c) => c.provider !== provider));
  }
  async listAiSecrets(workspaceId: string): Promise<WorkspaceAiSecret[]> {
    return (this.aiSecrets.get(workspaceId) ?? []).map(({ workspaceId: w, provider, last4, updatedAt }) => ({ workspaceId: w, provider, last4, updatedAt }));
  }
  async getAiSecretRecords(workspaceId: string) {
    return [...(this.aiSecrets.get(workspaceId) ?? [])];
  }
  async saveAiSecret(workspaceId: string, data: { provider: WorkspaceAiSecret["provider"]; secretEnc: string; last4: string }) {
    const record: WorkspaceAiSecretRecord = { workspaceId, provider: data.provider, secretEnc: data.secretEnc, last4: data.last4, updatedAt: new Date().toISOString() };
    this.aiSecrets.set(workspaceId, [...(this.aiSecrets.get(workspaceId) ?? []).filter((s) => s.provider !== data.provider), record]);
    return { workspaceId, provider: record.provider, last4: record.last4, updatedAt: record.updatedAt };
  }
  async deleteAiSecret(workspaceId: string, provider: WorkspaceAiSecret["provider"]) {
    this.aiSecrets.set(workspaceId, (this.aiSecrets.get(workspaceId) ?? []).filter((s) => s.provider !== provider));
  }
  async upsertPublishedPost(workspaceId: string, post: Omit<Post, "id" | "workspaceId"> & { externalId: string }): Promise<Post> {
    const list = this.publishedPosts.get(workspaceId) ?? [];
    const existing = list.find((p) => p.externalId === post.externalId);
    const saved: Post = { ...post, id: existing?.id ?? `post_${Date.now()}_${++this.idCounter}`, workspaceId };
    this.publishedPosts.set(workspaceId, existing ? list.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...list]);
    return saved;
  }
}
