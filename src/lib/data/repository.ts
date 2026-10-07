import type {
  Appointment,
  AppointmentInput,
  AppointmentUpdate,
  Product,
  ProductInput,
  SupplierQuote,
  SupplierQuoteInput,
  AssistantSettings,
  AssistantSettingsUpdate,
  CoworkerBrief,
  CoworkerBriefUpdate,
  Customer,
  CustomerInput,
  CustomerMessage,
  CustomerMessageInput,
  CustomerUpdate,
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
  TrendScan,
  TrendScanUpdate,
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
  upsertUser(user: { id: string; email: string; fullName?: string | null; avatarUrl?: string | null }): Promise<User>;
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

  // Business co-worker briefs (newest first)
  createBrief(workspaceId: string): Promise<CoworkerBrief>;
  updateBrief(workspaceId: string, briefId: string, data: CoworkerBriefUpdate): Promise<CoworkerBrief | null>;
  getLatestBrief(workspaceId: string): Promise<CoworkerBrief | null>;

  // Live trend scans (newest first)
  createTrendScan(workspaceId: string, location: string): Promise<TrendScan>;
  updateTrendScan(workspaceId: string, scanId: string, data: TrendScanUpdate): Promise<TrendScan | null>;
  getLatestTrendScan(workspaceId: string): Promise<TrendScan | null>;

  // Customers / patients — workspace-scoped, except the portal lookup by secret token.
  listCustomers(workspaceId: string): Promise<Customer[]>;
  getCustomer(workspaceId: string, customerId: string): Promise<Customer | null>;
  /** Portal access: finds a customer by their secret token across workspaces. */
  getCustomerByToken(accessToken: string): Promise<Customer | null>;
  createCustomer(workspaceId: string, data: CustomerInput & { accessToken: string }): Promise<Customer>;
  updateCustomer(workspaceId: string, customerId: string, data: CustomerUpdate): Promise<Customer | null>;
  deleteCustomer(workspaceId: string, customerId: string): Promise<void>;
  /** Oldest first. */
  listCustomerMessages(workspaceId: string, customerId: string, options?: { limit?: number }): Promise<CustomerMessage[]>;
  addCustomerMessage(workspaceId: string, customerId: string, data: CustomerMessageInput): Promise<CustomerMessage>;
  /** Marks unread messages from the given senders as read. */
  markCustomerMessagesRead(workspaceId: string, customerId: string, senders: CustomerMessage["sender"][]): Promise<void>;

  // Customer-facing assistant settings (defaults when never saved)
  getAssistantSettings(workspaceId: string): Promise<AssistantSettings>;
  saveAssistantSettings(workspaceId: string, data: AssistantSettingsUpdate): Promise<AssistantSettings>;

  // Stock & margins
  listProducts(workspaceId: string): Promise<Product[]>;
  getProduct(workspaceId: string, productId: string): Promise<Product | null>;
  createProduct(workspaceId: string, data: ProductInput): Promise<Product>;
  updateProduct(workspaceId: string, productId: string, data: Partial<ProductInput>): Promise<Product | null>;
  deleteProduct(workspaceId: string, productId: string): Promise<void>;
  listSupplierQuotes(workspaceId: string, productId?: string): Promise<SupplierQuote[]>;
  upsertSupplierQuote(workspaceId: string, productId: string, data: SupplierQuoteInput & { id?: string }): Promise<SupplierQuote>;
  deleteSupplierQuote(workspaceId: string, quoteId: string): Promise<void>;

  // Appointments (customerId must belong to the workspace)
  listAppointments(workspaceId: string, range?: { from?: string; to?: string }): Promise<Appointment[]>;
  createAppointment(workspaceId: string, data: AppointmentInput): Promise<Appointment>;
  updateAppointment(workspaceId: string, appointmentId: string, data: AppointmentUpdate): Promise<Appointment | null>;
  deleteAppointment(workspaceId: string, appointmentId: string): Promise<void>;
}
