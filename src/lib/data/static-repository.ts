import { DEMO_WORKSPACE_ID, getDemoDataset } from "@/lib/demo/seed";
import {
  DEFAULT_BRAND,
  type Appointment,
  type AppointmentInput,
  type AppointmentUpdate,
  type Product,
  type ProductInput,
  type SupplierQuote,
  type SupplierQuoteInput,
  type AssistantSettings,
  type AssistantSettingsUpdate,
  type CoworkerBrief,
  type CoworkerBriefUpdate,
  type TrendScan,
  type TrendScanUpdate,
  type Customer,
  type CustomerInput,
  type CustomerMessage,
  type CustomerMessageInput,
  type CustomerUpdate,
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
import { demoCustomers } from "./demo-customers";
import { demoAppointments, demoStock } from "./demo-stock";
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
  private briefs = new Map<string, CoworkerBrief[]>();
  private trendScans = new Map<string, TrendScan[]>();
  private customers = new Map<string, Customer[]>();
  private customerMessages = new Map<string, CustomerMessage[]>();
  private assistant = new Map<string, AssistantSettings>();
  private customersSeeded = false;
  private products = new Map<string, Product[]>();
  private quotes = new Map<string, SupplierQuote[]>();
  private appointments = new Map<string, Appointment[]>();
  private stockSeeded = false;

  private seedStock() {
    if (this.stockSeeded) return;
    this.stockSeeded = true;
    this.seedCustomers();
    const { products, quotes } = demoStock(DEMO_WORKSPACE_ID);
    this.products.set(DEMO_WORKSPACE_ID, products);
    this.quotes.set(DEMO_WORKSPACE_ID, quotes);
    this.appointments.set(DEMO_WORKSPACE_ID, demoAppointments(DEMO_WORKSPACE_ID));
  }

  /** Demo patients for the demo workspace, created on first access. */
  private seedCustomers() {
    if (this.customersSeeded) return;
    this.customersSeeded = true;
    const { customers, messages } = demoCustomers(DEMO_WORKSPACE_ID);
    this.customers.set(DEMO_WORKSPACE_ID, customers);
    for (const m of messages) this.customerMessages.set(m.customerId, [...(this.customerMessages.get(m.customerId) ?? []), m]);
  }

  private ds() {
    return getDemoDataset();
  }

  async getWorkspace(workspaceId: string) {
    return this.workspaceStore.get(workspaceId) ?? (workspaceId === DEMO_WORKSPACE_ID ? this.ds().workspace : null);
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

  async createWorkspace(userId: string, data: WorkspaceInput): Promise<Workspace> {
    const id = `ws_${Date.now()}_${++this.idCounter}`;
    const ws: Workspace = { id, ...data, plan: data.plan ?? "starter", brand: { ...DEFAULT_BRAND, ...data.brand } };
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

  /* ---------------------------------- co-worker ---------------------------------- */

  async createBrief(workspaceId: string): Promise<CoworkerBrief> {
    const now = new Date().toISOString();
    const brief: CoworkerBrief = { id: `brief_${Date.now()}_${++this.idCounter}`, workspaceId, status: "generating", content: null, sources: [], provider: null, error: null, createdAt: now, updatedAt: now };
    this.briefs.set(workspaceId, [brief, ...(this.briefs.get(workspaceId) ?? [])]);
    return brief;
  }

  async updateBrief(workspaceId: string, briefId: string, data: CoworkerBriefUpdate): Promise<CoworkerBrief | null> {
    const list = this.briefs.get(workspaceId) ?? [];
    const existing = list.find((b) => b.id === briefId);
    if (!existing) return null;
    const updated = { ...existing, ...data, updatedAt: new Date().toISOString() };
    this.briefs.set(workspaceId, list.map((b) => (b.id === briefId ? updated : b)));
    return updated;
  }

  async getLatestBrief(workspaceId: string) {
    return this.briefs.get(workspaceId)?.[0] ?? null;
  }

  /* ---------------------------------- trend scans ---------------------------------- */

  async createTrendScan(workspaceId: string, location: string): Promise<TrendScan> {
    const now = new Date().toISOString();
    const scan: TrendScan = { id: `scan_${Date.now()}_${++this.idCounter}`, workspaceId, status: "running", location, content: null, provider: null, error: null, createdAt: now, updatedAt: now };
    // Keep the last few scans per workspace; older ones are only history.
    this.trendScans.set(workspaceId, [scan, ...(this.trendScans.get(workspaceId) ?? [])].slice(0, 5));
    return scan;
  }

  async updateTrendScan(workspaceId: string, scanId: string, data: TrendScanUpdate): Promise<TrendScan | null> {
    const list = this.trendScans.get(workspaceId) ?? [];
    const existing = list.find((s) => s.id === scanId);
    if (!existing) return null;
    const updated = { ...existing, ...data, updatedAt: new Date().toISOString() };
    this.trendScans.set(workspaceId, list.map((s) => (s.id === scanId ? updated : s)));
    return updated;
  }

  async getLatestTrendScan(workspaceId: string) {
    return this.trendScans.get(workspaceId)?.[0] ?? null;
  }

  /* ---------------------------------- customers ---------------------------------- */

  async listCustomers(workspaceId: string) {
    this.seedCustomers();
    return [...(this.customers.get(workspaceId) ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getCustomer(workspaceId: string, customerId: string) {
    this.seedCustomers();
    return this.customers.get(workspaceId)?.find((c) => c.id === customerId) ?? null;
  }

  async getCustomerByToken(accessToken: string) {
    this.seedCustomers();
    for (const list of this.customers.values()) {
      const found = list.find((c) => c.accessToken === accessToken);
      if (found) return found;
    }
    return null;
  }

  async createCustomer(workspaceId: string, data: CustomerInput & { accessToken: string }): Promise<Customer> {
    this.seedCustomers();
    const now = new Date().toISOString();
    const customer: Customer = { id: `cust_${Date.now()}_${++this.idCounter}`, workspaceId, ...data, lastSeenAt: null, createdAt: now, updatedAt: now };
    this.customers.set(workspaceId, [customer, ...(this.customers.get(workspaceId) ?? [])]);
    return customer;
  }

  async updateCustomer(workspaceId: string, customerId: string, data: CustomerUpdate) {
    const existing = await this.getCustomer(workspaceId, customerId);
    if (!existing) return null;
    const updated: Customer = { ...existing, ...data, updatedAt: new Date().toISOString() };
    this.customers.set(workspaceId, (this.customers.get(workspaceId) ?? []).map((c) => (c.id === customerId ? updated : c)));
    return updated;
  }

  async deleteCustomer(workspaceId: string, customerId: string) {
    if (!(await this.getCustomer(workspaceId, customerId))) return;
    this.customers.set(workspaceId, (this.customers.get(workspaceId) ?? []).filter((c) => c.id !== customerId));
    this.customerMessages.delete(customerId);
  }

  async listCustomerMessages(workspaceId: string, customerId: string, options?: { limit?: number }) {
    if (!(await this.getCustomer(workspaceId, customerId))) return [];
    const list = this.customerMessages.get(customerId) ?? [];
    return options?.limit ? list.slice(-options.limit) : [...list];
  }

  async addCustomerMessage(workspaceId: string, customerId: string, data: CustomerMessageInput): Promise<CustomerMessage> {
    if (!(await this.getCustomer(workspaceId, customerId))) throw new Error("Customer not found");
    const message: CustomerMessage = {
      id: `cmsg_${Date.now()}_${++this.idCounter}`,
      workspaceId,
      customerId,
      ...data,
      createdById: data.createdById ?? null,
      readAt: null,
      createdAt: new Date().toISOString(),
    };
    this.customerMessages.set(customerId, [...(this.customerMessages.get(customerId) ?? []), message]);
    await this.updateCustomer(workspaceId, customerId, {});
    return message;
  }

  async markCustomerMessagesRead(workspaceId: string, customerId: string, senders: CustomerMessage["sender"][]) {
    if (!(await this.getCustomer(workspaceId, customerId))) return;
    const now = new Date().toISOString();
    this.customerMessages.set(
      customerId,
      (this.customerMessages.get(customerId) ?? []).map((m) => (!m.readAt && senders.includes(m.sender) ? { ...m, readAt: now } : m)),
    );
  }

  /* ---------------------------------- assistant ---------------------------------- */

  async getAssistantSettings(workspaceId: string): Promise<AssistantSettings> {
    return this.assistant.get(workspaceId) ?? { workspaceId, enabled: true, name: "", greeting: "", instructions: "", updatedAt: new Date(0).toISOString() };
  }

  async saveAssistantSettings(workspaceId: string, data: AssistantSettingsUpdate) {
    const updated = { ...(await this.getAssistantSettings(workspaceId)), ...data, updatedAt: new Date().toISOString() };
    this.assistant.set(workspaceId, updated);
    return updated;
  }

  /* ---------------------------------- stock & margins ---------------------------------- */

  async listProducts(workspaceId: string) {
    this.seedStock();
    return [...(this.products.get(workspaceId) ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  }

  async getProduct(workspaceId: string, productId: string) {
    this.seedStock();
    return this.products.get(workspaceId)?.find((p) => p.id === productId) ?? null;
  }

  async createProduct(workspaceId: string, data: ProductInput): Promise<Product> {
    this.seedStock();
    const now = new Date().toISOString();
    const p: Product = { id: `prod_${Date.now()}_${++this.idCounter}`, workspaceId, ...data, createdAt: now, updatedAt: now };
    this.products.set(workspaceId, [...(this.products.get(workspaceId) ?? []), p]);
    return p;
  }

  async updateProduct(workspaceId: string, productId: string, data: Partial<ProductInput>) {
    const existing = await this.getProduct(workspaceId, productId);
    if (!existing) return null;
    const updated = { ...existing, ...data, updatedAt: new Date().toISOString() };
    this.products.set(workspaceId, (this.products.get(workspaceId) ?? []).map((p) => (p.id === productId ? updated : p)));
    return updated;
  }

  async deleteProduct(workspaceId: string, productId: string) {
    this.seedStock();
    this.products.set(workspaceId, (this.products.get(workspaceId) ?? []).filter((p) => p.id !== productId));
    this.quotes.set(workspaceId, (this.quotes.get(workspaceId) ?? []).filter((q) => q.productId !== productId));
  }

  async listSupplierQuotes(workspaceId: string, productId?: string) {
    this.seedStock();
    return (this.quotes.get(workspaceId) ?? []).filter((q) => !productId || q.productId === productId).sort((a, b) => a.costPrice - b.costPrice);
  }

  async upsertSupplierQuote(workspaceId: string, productId: string, data: SupplierQuoteInput & { id?: string }): Promise<SupplierQuote> {
    if (!(await this.getProduct(workspaceId, productId))) throw new Error("Product not found");
    const list = this.quotes.get(workspaceId) ?? [];
    const { id, ...fields } = data;
    const now = new Date().toISOString();
    if (id) {
      const existing = list.find((q) => q.id === id && q.productId === productId);
      if (!existing) throw new Error("Quote not found");
      const updated = { ...existing, ...fields, updatedAt: now };
      this.quotes.set(workspaceId, list.map((q) => (q.id === id ? updated : q)));
      return updated;
    }
    const q: SupplierQuote = { id: `quote_${Date.now()}_${++this.idCounter}`, workspaceId, productId, ...fields, updatedAt: now };
    this.quotes.set(workspaceId, [...list, q]);
    return q;
  }

  async deleteSupplierQuote(workspaceId: string, quoteId: string) {
    this.seedStock();
    this.quotes.set(workspaceId, (this.quotes.get(workspaceId) ?? []).filter((q) => q.id !== quoteId));
  }

  /* ---------------------------------- appointments ---------------------------------- */

  async listAppointments(workspaceId: string, range?: { from?: string; to?: string }) {
    this.seedStock();
    return (this.appointments.get(workspaceId) ?? [])
      .filter((a) => (!range?.from || a.startsAt >= range.from) && (!range?.to || a.startsAt < range.to))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  async createAppointment(workspaceId: string, data: AppointmentInput): Promise<Appointment> {
    this.seedStock();
    if (!(await this.getCustomer(workspaceId, data.customerId))) throw new Error("Customer not found");
    const now = new Date().toISOString();
    const a: Appointment = { id: `appt_${Date.now()}_${++this.idCounter}`, workspaceId, ...data, startsAt: new Date(data.startsAt).toISOString(), remindedAt: null, createdAt: now, updatedAt: now };
    this.appointments.set(workspaceId, [...(this.appointments.get(workspaceId) ?? []), a]);
    return a;
  }

  async updateAppointment(workspaceId: string, appointmentId: string, data: AppointmentUpdate) {
    this.seedStock();
    if (data.customerId && !(await this.getCustomer(workspaceId, data.customerId))) throw new Error("Customer not found");
    const list = this.appointments.get(workspaceId) ?? [];
    const existing = list.find((a) => a.id === appointmentId);
    if (!existing) return null;
    const updated: Appointment = { ...existing, ...data, ...(data.startsAt ? { startsAt: new Date(data.startsAt).toISOString() } : {}), updatedAt: new Date().toISOString() };
    this.appointments.set(workspaceId, list.map((a) => (a.id === appointmentId ? updated : a)));
    return updated;
  }

  async deleteAppointment(workspaceId: string, appointmentId: string) {
    this.seedStock();
    this.appointments.set(workspaceId, (this.appointments.get(workspaceId) ?? []).filter((a) => a.id !== appointmentId));
  }
}
