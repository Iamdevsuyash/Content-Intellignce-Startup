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
  LiveTrendInput,
  LocalEvent,
  SourceHealthDay,
  Post,
  Publication,
  PublicationCreate,
  PublicationUpdate,
  SocialConnection,
  SocialConnectionRecord,
  WorkspaceAiSecret,
  WorkspaceAiSecretRecord,
  Trend,
  TrendSignal,
  TrendSignalInput,
  TrendSignalSource,
  User,
  Workspace,
  WorkspaceLocation,
  WorkspaceLocationInput,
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
  /** Creates or replaces the workspace's metric row for each date (idempotent: the same rows twice change nothing). Returns how many were written. */
  upsertDailyMetrics(workspaceId: string, rows: DailyMetric[]): Promise<number>;
  /** Seeded/global trends plus the workspace's unexpired live trends. */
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
  /** How many generations were created in the window (`since` inclusive, `before` exclusive), across all workspaces unless one is named. Used for the daily free-tier limits. */
  countGenerations(filter: { format?: ContentGeneration["format"]; workspaceId?: string; since: Date; before?: Date }): Promise<number>;
  updateGeneration(workspaceId: string, generationId: string, data: GenerationUpdate): Promise<ContentGeneration | null>;
  /**
   * A generation that paused between stages (status `queued` with a `currentStage`) is taken over by
   * exactly one caller: true for the one that moved it to `running`, false for everyone else.
   */
  claimGenerationHandoff(workspaceId: string, generationId: string): Promise<boolean>;

  // Business co-worker briefs (newest first)
  createBrief(workspaceId: string): Promise<CoworkerBrief>;
  updateBrief(workspaceId: string, briefId: string, data: CoworkerBriefUpdate): Promise<CoworkerBrief | null>;
  getLatestBrief(workspaceId: string): Promise<CoworkerBrief | null>;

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
  // Trend signals (global, written by the background trend fetcher — see src/lib/trends)
  listTrendSignals(filter: { regions?: string[]; source?: TrendSignalSource; seenSince?: Date }): Promise<TrendSignal[]>;
  /** Upsert by (source, key, region): bumps lastSeenAt/seenCount and appends an observation. */
  recordTrendSignals(signals: TrendSignalInput[], observedAt: Date): Promise<{ created: number; updated: number }>;
  /** Deletes signals not seen since the cutoff (keeping upcoming calendar events) and old observations. */
  pruneTrendSignals(cutoff: Date): Promise<number>;
  /** Every workspace, for jobs that run across all of them. */
  listAllWorkspaces(): Promise<Workspace[]>;
  /** Replaces the workspace's live trends with a freshly matched set. */
  replaceLiveTrends(workspaceId: string, trends: LiveTrendInput[]): Promise<void>;
  /** The workspace's primary service area (where its customers are), or null when never set. */
  getWorkspaceLocation(workspaceId: string): Promise<WorkspaceLocation | null>;
  saveWorkspaceLocation(workspaceId: string, input: WorkspaceLocationInput): Promise<WorkspaceLocation>;
  /** Every workspace's primary service area, for the trend fetcher. */
  listWorkspaceLocations(): Promise<WorkspaceLocation[]>;
  /** Festivals and local events stored in the database (the bundled calendar is merged in by src/lib/trends/events.ts). */
  listLocalEvents(): Promise<LocalEvent[]>;
  /** Upserts by id. */
  saveLocalEvents(events: LocalEvent[]): Promise<void>;
  /** Trend source health, one row per source, region and day (src/lib/trends/health.ts). */
  getSourceHealth(source: string, region: string, day: string): Promise<SourceHealthDay | null>;
  saveSourceHealth(row: SourceHealthDay): Promise<void>;
  listSourceHealth(sinceDay: string): Promise<SourceHealthDay[]>;

  // Publishing — scoped to the workspace like assets.
  listPublications(workspaceId: string, filter?: { generationId?: string; limit?: number }): Promise<Publication[]>;
  getPublication(workspaceId: string, publicationId: string): Promise<Publication | null>;
  createPublication(workspaceId: string, data: PublicationCreate): Promise<Publication>;
  updatePublication(workspaceId: string, publicationId: string, data: PublicationUpdate): Promise<Publication | null>;
  /** Published or scheduled publications (with a provider id) created since `since`, across all workspaces, for the insights sync. */
  listPublicationsToSync(since: Date): Promise<Publication[]>;
  /** Connections as the browser may see them (never the secret). */
  listSocialConnections(workspaceId: string): Promise<SocialConnection[]>;
  /** The connection with its encrypted secret; server use only. */
  getSocialConnection(workspaceId: string, provider: string): Promise<SocialConnectionRecord | null>;
  /** Creates or replaces the workspace's connection to a provider. */
  saveSocialConnection(workspaceId: string, data: { provider: string; label: string; secretEnc: string }): Promise<SocialConnection>;
  deleteSocialConnection(workspaceId: string, provider: string): Promise<void>;
  /** The workspace's AI provider keys as the browser may see them (provider, last 4); never the key. */
  listAiSecrets(workspaceId: string): Promise<WorkspaceAiSecret[]>;
  /** The secrets with their encrypted keys; server use only (resolving the AI config). */
  getAiSecretRecords(workspaceId: string): Promise<WorkspaceAiSecretRecord[]>;
  /** Creates or replaces the workspace's key for a provider. */
  saveAiSecret(workspaceId: string, data: { provider: WorkspaceAiSecret["provider"]; secretEnc: string; last4: string; updatedById?: string | null }): Promise<WorkspaceAiSecret>;
  deleteAiSecret(workspaceId: string, provider: WorkspaceAiSecret["provider"]): Promise<void>;
  /** Creates or updates the Post that carries a publication's numbers, keyed by its provider id. */
  upsertPublishedPost(workspaceId: string, post: Omit<Post, "id" | "workspaceId"> & { externalId: string }): Promise<Post>;
}
