import type {
  Appointment as AppointmentRow,
  Product as ProductRow,
  SupplierQuote as QuoteRow,
  Asset as AssetRow,
  AssistantSettings as AssistantRow,
  ContentGeneration as GenerationRow,
  CoworkerBrief as BriefRow,
  Customer as CustomerRow,
  CustomerMessage as CustomerMessageRow,
  SourceHealthDaily as SourceHealthRow,
  WorkspaceLocation as WorkspaceLocationRow,
  Post as PostRow,
  Prisma,
  PrismaClient,
  Publication as PublicationRow,
  SocialConnection as ConnectionRow,
  WorkspaceAiSecret as AiSecretRow,
  TrendObservation as ObservationRow,
  TrendSignal as SignalRow,
  Workspace as WorkspaceRow,
} from "@prisma/client";
import type {
  Appointment,
  AppointmentInput,
  AppointmentStatus,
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
  CustomerMessageKind,
  CustomerMessageSender,
  CustomerUpdate,
  WebSource,
  Asset,
  AssetInput,
  AssetSource,
  AssetType,
  AssetUpdate,
  BrandFont,
  BrandProfile,
  CalendarItem,
  CalendarStatus,
  Competitor,
  ContentCategory,
  ContentFormat,
  ContentGeneration,
  DailyMetric,
  GenerationCreate,
  GenerationFormat,
  GenerationInput,
  GenerationStage,
  GenerationStatus,
  GenerationUpdate,
  Industry,
  Platform,
  Post,
  Publication,
  PublicationCreate,
  PublicationStatus,
  PublicationUpdate,
  SocialConnection,
  SocialConnectionRecord,
  WorkspaceAiSecret,
  WorkspaceAiSecretRecord,
  Tone,
  LiveTrendInput,
  LocalEvent,
  SourceHealthDay,
  Trend,
  TrendLabel,
  TrendNewsItem,
  TrendHinglish,
  TrendOrigin,
  TrendSignal,
  TrendSignalInput,
  TrendSignalKind,
  TrendSignalSource,
  TrendType,
  User,
  Workspace,
  WorkspaceInput,
  WorkspaceLocation,
  WorkspaceLocationInput,
  WorkspaceRole,
  WorkspaceUpdate,
} from "@/lib/types";
import { DEFAULT_DETAILS } from "@/lib/types";
import { mergeDetails, normalizeDetails } from "@/lib/workspace/details";
import type { Repository } from "./repository";

/**
 * PostgreSQL repository. Only instantiated when DATABASE_URL is set; the Prisma client is created
 * lazily so the app can build and run without a database.
 */
export class PrismaRepository implements Repository {
  readonly kind = "prisma" as const;
  constructor(private readonly prisma: PrismaClient) {}

  async getWorkspace(workspaceId: string): Promise<Workspace | null> {
    const w = await this.prisma.workspace.findUnique({ where: { id: workspaceId } });
    return w ? toWorkspace(w) : null;
  }

  async listPosts(workspaceId: string): Promise<Post[]> {
    const rows = await this.prisma.post.findMany({ where: { workspaceId }, orderBy: { publishedAt: "desc" } });
    return rows.map(toPost);
  }

  async getPost(workspaceId: string, postId: string) {
    return (await this.listPosts(workspaceId)).find((p) => p.id === postId) ?? null;
  }

  async listMetrics(workspaceId: string): Promise<DailyMetric[]> {
    const rows = await this.prisma.dailyMetric.findMany({ where: { workspaceId }, orderBy: { date: "asc" } });
    return rows.map((r) => ({
      date: r.date.toISOString().slice(0, 10),
      reach: r.reach,
      impressions: r.impressions,
      engagement: r.engagement,
      followers: r.followers,
      followerDelta: r.followerDelta,
      posts: r.posts,
      profileVisits: r.profileVisits,
    }));
  }

  async upsertDailyMetrics(workspaceId: string, rows: DailyMetric[]): Promise<number> {
    if (!rows.length) return 0;
    await this.prisma.$transaction(
      rows.map((m) => {
        const data = { reach: m.reach, impressions: m.impressions, engagement: m.engagement, followers: m.followers, followerDelta: m.followerDelta, posts: m.posts, profileVisits: m.profileVisits };
        const date = new Date(`${m.date}T00:00:00.000Z`);
        return this.prisma.dailyMetric.upsert({ where: { workspaceId_date: { workspaceId, date } }, create: { workspaceId, date, ...data }, update: data });
      }),
    );
    return rows.length;
  }

  async listTrends(workspaceId: string): Promise<Trend[]> {
    const rows = await this.prisma.trend.findMany({
      where: { OR: [{ workspaceId }, { workspaceId: null }], AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }] },
      orderBy: { opportunityScore: "desc" },
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type as TrendType,
      description: r.description,
      trendScore: r.trendScore,
      growthRate: r.growthRate,
      competition: r.competition,
      industryRelevance: r.industryRelevance,
      opportunityScore: r.opportunityScore,
      label: r.label as TrendLabel,
      volume: r.volume,
      history: r.history,
      platforms: r.platforms as Platform[],
      peakWindow: r.peakWindow ?? undefined,
      contentIdeas: r.contentIdeas,
      hinglish: toTrendHinglish(r.hinglish),
      relatedHashtags: r.relatedHashtags,
      origin: r.origin as TrendOrigin,
      signalId: r.signalId ?? undefined,
      expiresAt: r.expiresAt?.toISOString(),
    }));
  }

  async listCompetitors(workspaceId: string): Promise<Competitor[]> {
    const rows = await this.prisma.competitor.findMany({ where: { workspaceId }, include: { posts: { orderBy: { publishedAt: "desc" } } } });
    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspaceId,
      name: r.name,
      handle: r.handle,
      platform: r.platform as Platform,
      location: r.location,
      followers: r.followers,
      followerHistory: r.followerHistory,
      postsPerWeek: r.postsPerWeek,
      avgEngagementRate: r.avgEngagementRate,
      avgReach: r.avgReach,
      topTopics: r.topTopics,
      formatMix: r.formatMix as Competitor["formatMix"],
      categoryMix: r.categoryMix as Competitor["categoryMix"],
      trendAdoption: r.trendAdoption,
      color: r.color,
      addedAt: r.addedAt.toISOString().slice(0, 10),
      recentPosts: r.posts.map((p) => ({
        id: p.id,
        title: p.title,
        format: p.format as ContentFormat,
        category: p.category as ContentCategory,
        platform: p.platform as Platform,
        publishedAt: p.publishedAt.toISOString().slice(0, 10),
        likes: p.likes,
        comments: p.comments,
        shares: p.shares,
        reach: p.reach,
        engagementRate: p.engagementRate,
      })),
    }));
  }

  async addCompetitor(workspaceId: string, c: Omit<Competitor, "id" | "workspaceId" | "addedAt">): Promise<Competitor> {
    const created = await this.prisma.competitor.create({
      data: {
        workspaceId,
        name: c.name,
        handle: c.handle,
        platform: c.platform,
        location: c.location,
        followers: c.followers,
        followerHistory: c.followerHistory,
        postsPerWeek: c.postsPerWeek,
        avgEngagementRate: c.avgEngagementRate,
        avgReach: c.avgReach,
        topTopics: c.topTopics,
        formatMix: c.formatMix,
        categoryMix: c.categoryMix,
        trendAdoption: c.trendAdoption,
        color: c.color,
        posts: {
          create: c.recentPosts.map((p) => ({
            title: p.title,
            format: p.format,
            category: p.category,
            platform: p.platform,
            publishedAt: new Date(p.publishedAt),
            likes: p.likes,
            comments: p.comments,
            shares: p.shares,
            reach: p.reach,
            engagementRate: p.engagementRate,
          })),
        },
      },
    });
    return { ...c, id: created.id, workspaceId, addedAt: created.addedAt.toISOString().slice(0, 10) };
  }

  async removeCompetitor(workspaceId: string, competitorId: string) {
    await this.prisma.competitor.deleteMany({ where: { id: competitorId, workspaceId } });
  }

  async listCalendar(workspaceId: string): Promise<CalendarItem[]> {
    const rows = await this.prisma.calendarItem.findMany({ where: { workspaceId }, orderBy: { date: "asc" } });
    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspaceId,
      title: r.title,
      date: r.date.toISOString().slice(0, 10),
      time: r.time ?? undefined,
      platform: r.platform as Platform,
      format: r.format as ContentFormat,
      category: r.category as ContentCategory,
      status: r.status as CalendarStatus,
      notes: r.notes ?? undefined,
      predictedScore: r.predictedScore ?? undefined,
      source: r.source as CalendarItem["source"],
    }));
  }

  async upsertCalendarItem(workspaceId: string, item: CalendarItem) {
    const data = {
      workspaceId,
      title: item.title,
      date: new Date(item.date),
      time: item.time ?? null,
      platform: item.platform,
      format: item.format,
      category: item.category,
      status: item.status,
      notes: item.notes ?? null,
      predictedScore: item.predictedScore ?? null,
      source: item.source,
    };
    await this.prisma.calendarItem.upsert({ where: { id: item.id }, create: { id: item.id, ...data }, update: data });
    return item;
  }

  async upsertCalendarItems(workspaceId: string, items: CalendarItem[]) {
    for (const item of items) await this.upsertCalendarItem(workspaceId, item);
    return items;
  }

  async deleteCalendarItem(workspaceId: string, itemId: string) {
    await this.prisma.calendarItem.deleteMany({ where: { id: itemId, workspaceId } });
  }

  async upsertUser(data: { id: string; email: string; fullName?: string | null; avatarUrl?: string | null; emailVerified?: boolean }): Promise<User> {
    const profile = {
      ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
      ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl } : {}),
    };
    let row;
    try {
      row = await this.prisma.user.upsert({
        where: { id: data.id },
        create: { id: data.id, email: data.email, fullName: data.fullName ?? null, avatarUrl: data.avatarUrl ?? null },
        update: { email: data.email, ...profile },
      });
    } catch (err) {
      if ((err as { code?: string }).code !== "P2002") throw err;
      row = await this.reclaimUserByEmail(data, profile);
    }
    return {
      id: row.id,
      email: row.email,
      fullName: row.fullName,
      avatarUrl: row.avatarUrl,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /**
   * Another row already holds this email under a different id: the auth account was deleted and
   * created again (Supabase issues a new id). Move that row, with its memberships (FK cascades on
   * update) and the generations it created, to the new id — but only for a verified email, so
   * signing up with someone else's address can't take over their workspaces.
   */
  private async reclaimUserByEmail(data: { id: string; email: string; emailVerified?: boolean }, profile: { fullName?: string | null; avatarUrl?: string | null }) {
    const [byEmail, byId] = await Promise.all([
      this.prisma.user.findUnique({ where: { email: data.email } }),
      this.prisma.user.findUnique({ where: { id: data.id } }),
    ]);
    if (!byEmail || byEmail.id === data.id) throw new Error("Could not save the signed-in user; please try again.");
    if (byId) {
      // Both rows exist (the email moved between accounts): keep this account, leave its email as is.
      console.warn(`[sitare/auth] user ${data.id} signed in with an email held by user ${byEmail.id}; email not updated.`);
      return this.prisma.user.update({ where: { id: data.id }, data: profile });
    }
    if (!data.emailVerified) {
      throw new Error("An account with this email already exists. Confirm your email address, then sign in again.");
    }
    const [row] = await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: byEmail.id }, data: { id: data.id, ...profile } }),
      this.prisma.contentGeneration.updateMany({ where: { createdById: byEmail.id }, data: { createdById: data.id } }),
    ]);
    console.info(`[sitare/auth] moved user ${byEmail.id} to recreated auth id ${data.id}.`);
    return row;
  }

  async getUser(userId: string): Promise<User | null> {
    const row = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      fullName: row.fullName,
      avatarUrl: row.avatarUrl,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createWorkspace(userId: string, data: WorkspaceInput): Promise<Workspace> {
    const created = await this.prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.create({
        data: {
          name: data.name,
          industry: data.industry,
          location: data.location,
          description: data.description,
          handle: data.handle,
          followers: data.followers ?? 0,
          platforms: data.platforms ?? ["instagram"],
          timezone: data.timezone ?? "Asia/Kolkata",
          ...(data.plan ? { plan: data.plan } : {}),
          ...brandToColumns(data.brand ?? {}),
          details: mergeDetails(structuredClone(DEFAULT_DETAILS), data.details) as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.workspaceMembership.create({
        data: {
          userId,
          workspaceId: ws.id,
          role: "OWNER",
        },
      });
      return ws;
    });

    return toWorkspace(created);
  }

  async updateWorkspace(workspaceId: string, data: WorkspaceUpdate): Promise<Workspace> {
    // Details are one JSON column updated as a partial: merge into what is stored.
    const details = data.details
      ? mergeDetails(normalizeDetails((await this.prisma.workspace.findUnique({ where: { id: workspaceId }, select: { details: true } }))?.details), data.details)
      : null;
    const updated = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.industry ? { industry: data.industry } : {}),
        ...(data.location ? { location: data.location } : {}),
        ...(data.description ? { description: data.description } : {}),
        ...(data.handle ? { handle: data.handle } : {}),
        ...(data.followers !== undefined ? { followers: data.followers } : {}),
        ...(data.platforms ? { platforms: data.platforms } : {}),
        ...(data.timezone ? { timezone: data.timezone } : {}),
        ...(data.plan ? { plan: data.plan } : {}),
        ...(data.brand ? brandToColumns(data.brand) : {}),
        ...(details ? { details: details as unknown as Prisma.InputJsonValue } : {}),
      },
    });
    return toWorkspace(updated);
  }

  async getUserWorkspaces(userId: string): Promise<Array<{ role: WorkspaceRole; workspace: Workspace }>> {
    const memberships = await this.prisma.workspaceMembership.findMany({
      where: { userId },
      include: { workspace: true },
      orderBy: { createdAt: "asc" },
    });
    return memberships.map((m) => ({
      role: m.role as WorkspaceRole,
      workspace: toWorkspace(m.workspace),
    }));
  }

  async getUserMembership(userId: string, workspaceId: string): Promise<WorkspaceRole | null> {
    const membership = await this.prisma.workspaceMembership.findUnique({
      where: {
        userId_workspaceId: {
          userId,
          workspaceId,
        },
      },
    });
    return (membership?.role as WorkspaceRole) ?? null;
  }
  async listAssets(workspaceId: string, filter?: { type?: AssetType }): Promise<Asset[]> {
    const rows = await this.prisma.asset.findMany({
      where: { workspaceId, ...(filter?.type ? { type: filter.type } : {}) },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(toAsset);
  }

  async getAsset(workspaceId: string, assetId: string): Promise<Asset | null> {
    const row = await this.prisma.asset.findFirst({ where: { id: assetId, workspaceId } });
    return row ? toAsset(row) : null;
  }

  async createAsset(workspaceId: string, data: AssetInput): Promise<Asset> {
    const row = await this.prisma.asset.create({ data: { workspaceId, ...data } });
    return toAsset(row);
  }

  async updateAsset(workspaceId: string, assetId: string, data: AssetUpdate): Promise<Asset | null> {
    const { count } = await this.prisma.asset.updateMany({ where: { id: assetId, workspaceId }, data });
    return count ? this.getAsset(workspaceId, assetId) : null;
  }

  async deleteAsset(workspaceId: string, assetId: string) {
    await this.prisma.asset.deleteMany({ where: { id: assetId, workspaceId } });
  }

  async markAssetsUsed(workspaceId: string, assetIds: string[]) {
    if (assetIds.length === 0) return;
    await this.prisma.asset.updateMany({
      where: { workspaceId, id: { in: assetIds } },
      data: { usageCount: { increment: 1 }, lastUsedAt: new Date() },
    });
  }

  async createGeneration(workspaceId: string, data: GenerationCreate): Promise<ContentGeneration> {
    const row = await this.prisma.contentGeneration.create({
      data: {
        workspaceId,
        format: data.format,
        input: data.input as unknown as Prisma.InputJsonValue,
        createdById: data.createdById ?? null,
        parentId: data.parentId ?? null,
        version: data.version ?? 1,
        stages: (data.stages ?? {}) as Prisma.InputJsonValue,
      },
    });
    return toGeneration(row);
  }

  async getGeneration(workspaceId: string, generationId: string): Promise<ContentGeneration | null> {
    const row = await this.prisma.contentGeneration.findFirst({ where: { id: generationId, workspaceId } });
    return row ? toGeneration(row) : null;
  }

  async listGenerations(workspaceId: string, options?: { limit?: number }): Promise<ContentGeneration[]> {
    const rows = await this.prisma.contentGeneration.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: options?.limit ?? 50,
    });
    return rows.map(toGeneration);
  }

  async countGenerations(filter: { format?: ContentGeneration["format"]; workspaceId?: string; since: Date; before?: Date }): Promise<number> {
    return this.prisma.contentGeneration.count({
      where: {
        ...(filter.workspaceId ? { workspaceId: filter.workspaceId } : {}),
        ...(filter.format ? { format: filter.format } : {}),
        createdAt: { gte: filter.since, ...(filter.before ? { lt: filter.before } : {}) },
      },
    });
  }

  async claimGenerationHandoff(workspaceId: string, generationId: string): Promise<boolean> {
    const { count } = await this.prisma.contentGeneration.updateMany({
      where: { id: generationId, workspaceId, status: "queued", currentStage: { not: null } },
      data: { status: "running" },
    });
    return count === 1;
  }

  async updateGeneration(workspaceId: string, generationId: string, data: GenerationUpdate): Promise<ContentGeneration | null> {
    const { stages, completedAt, ...rest } = data;
    const { count } = await this.prisma.contentGeneration.updateMany({
      where: { id: generationId, workspaceId },
      data: {
        ...rest,
        ...(stages !== undefined ? { stages: stages as Prisma.InputJsonValue } : {}),
        ...(completedAt !== undefined ? { completedAt: completedAt ? new Date(completedAt) : null } : {}),
      },
    });
    return count ? this.getGeneration(workspaceId, generationId) : null;
  }
  /* ---------------------------------- co-worker ---------------------------------- */

  async createBrief(workspaceId: string): Promise<CoworkerBrief> {
    return toBrief(await this.prisma.coworkerBrief.create({ data: { workspaceId } }));
  }

  async updateBrief(workspaceId: string, briefId: string, data: CoworkerBriefUpdate): Promise<CoworkerBrief | null> {
    const { count } = await this.prisma.coworkerBrief.updateMany({
      where: { id: briefId, workspaceId },
      data: {
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.content !== undefined ? { content: data.content as Prisma.InputJsonValue } : {}),
        ...(data.sources !== undefined ? { sources: data.sources as unknown as Prisma.InputJsonValue } : {}),
        ...(data.provider !== undefined ? { provider: data.provider } : {}),
        ...(data.error !== undefined ? { error: data.error } : {}),
      },
    });
    if (!count) return null;
    const row = await this.prisma.coworkerBrief.findFirst({ where: { id: briefId, workspaceId } });
    return row ? toBrief(row) : null;
  }

  async getLatestBrief(workspaceId: string): Promise<CoworkerBrief | null> {
    const row = await this.prisma.coworkerBrief.findFirst({ where: { workspaceId }, orderBy: { createdAt: "desc" } });
    return row ? toBrief(row) : null;
  }

  /* ---------------------------------- customers ---------------------------------- */

  async listCustomers(workspaceId: string): Promise<Customer[]> {
    const rows = await this.prisma.customer.findMany({ where: { workspaceId }, orderBy: { updatedAt: "desc" } });
    return rows.map(toCustomer);
  }

  async getCustomer(workspaceId: string, customerId: string): Promise<Customer | null> {
    const row = await this.prisma.customer.findFirst({ where: { id: customerId, workspaceId } });
    return row ? toCustomer(row) : null;
  }

  async getCustomerByToken(accessToken: string): Promise<Customer | null> {
    const row = await this.prisma.customer.findUnique({ where: { accessToken } });
    return row ? toCustomer(row) : null;
  }

  async createCustomer(workspaceId: string, data: CustomerInput & { accessToken: string }): Promise<Customer> {
    const row = await this.prisma.customer.create({ data: { workspaceId, ...data, consentAt: data.consentAt ? new Date(data.consentAt) : null } });
    return toCustomer(row);
  }

  async updateCustomer(workspaceId: string, customerId: string, data: CustomerUpdate): Promise<Customer | null> {
    const { consentAt, lastSeenAt, ...rest } = data;
    const { count } = await this.prisma.customer.updateMany({
      where: { id: customerId, workspaceId },
      data: {
        ...rest,
        ...(consentAt !== undefined ? { consentAt: consentAt ? new Date(consentAt) : null } : {}),
        ...(lastSeenAt !== undefined ? { lastSeenAt: lastSeenAt ? new Date(lastSeenAt) : null } : {}),
        updatedAt: new Date(),
      },
    });
    return count ? this.getCustomer(workspaceId, customerId) : null;
  }

  async deleteCustomer(workspaceId: string, customerId: string) {
    await this.prisma.customer.deleteMany({ where: { id: customerId, workspaceId } });
  }

  async listCustomerMessages(workspaceId: string, customerId: string, options?: { limit?: number }): Promise<CustomerMessage[]> {
    const rows = await this.prisma.customerMessage.findMany({
      where: { workspaceId, customerId },
      orderBy: { createdAt: "desc" },
      take: options?.limit ?? 500,
    });
    return rows.reverse().map(toCustomerMessage);
  }

  async addCustomerMessage(workspaceId: string, customerId: string, data: CustomerMessageInput): Promise<CustomerMessage> {
    const customer = await this.getCustomer(workspaceId, customerId);
    if (!customer) throw new Error("Customer not found");
    const [row] = await this.prisma.$transaction([
      this.prisma.customerMessage.create({
        data: {
          workspaceId,
          customerId,
          kind: data.kind,
          sender: data.sender,
          title: data.title,
          body: data.body,
          data: data.data as Prisma.InputJsonValue,
          createdById: data.createdById ?? null,
        },
      }),
      this.prisma.customer.update({ where: { id: customerId }, data: { updatedAt: new Date() } }),
    ]);
    return toCustomerMessage(row);
  }

  async markCustomerMessagesRead(workspaceId: string, customerId: string, senders: CustomerMessage["sender"][]) {
    await this.prisma.customerMessage.updateMany({
      where: { workspaceId, customerId, readAt: null, sender: { in: senders } },
      data: { readAt: new Date() },
    });
  }

  /* ---------------------------------- assistant ---------------------------------- */

  async getAssistantSettings(workspaceId: string): Promise<AssistantSettings> {
    const row = await this.prisma.assistantSettings.findUnique({ where: { workspaceId } });
    return row ? toAssistant(row) : { workspaceId, enabled: true, name: "", greeting: "", instructions: "", updatedAt: new Date(0).toISOString() };
  }

  async saveAssistantSettings(workspaceId: string, data: AssistantSettingsUpdate): Promise<AssistantSettings> {
    const row = await this.prisma.assistantSettings.upsert({ where: { workspaceId }, create: { workspaceId, ...data }, update: data });
    return toAssistant(row);
  }
  /* ---------------------------------- stock & margins ---------------------------------- */

  async listProducts(workspaceId: string): Promise<Product[]> {
    return (await this.prisma.product.findMany({ where: { workspaceId }, orderBy: { name: "asc" } })).map(toProduct);
  }

  async getProduct(workspaceId: string, productId: string): Promise<Product | null> {
    const row = await this.prisma.product.findFirst({ where: { id: productId, workspaceId } });
    return row ? toProduct(row) : null;
  }

  async createProduct(workspaceId: string, data: ProductInput): Promise<Product> {
    return toProduct(await this.prisma.product.create({ data: { workspaceId, ...data } }));
  }

  async updateProduct(workspaceId: string, productId: string, data: Partial<ProductInput>): Promise<Product | null> {
    const { count } = await this.prisma.product.updateMany({ where: { id: productId, workspaceId }, data });
    return count ? this.getProduct(workspaceId, productId) : null;
  }

  async deleteProduct(workspaceId: string, productId: string) {
    await this.prisma.product.deleteMany({ where: { id: productId, workspaceId } });
  }

  async listSupplierQuotes(workspaceId: string, productId?: string): Promise<SupplierQuote[]> {
    const rows = await this.prisma.supplierQuote.findMany({ where: { workspaceId, ...(productId ? { productId } : {}) }, orderBy: { costPrice: "asc" } });
    return rows.map(toQuote);
  }

  async upsertSupplierQuote(workspaceId: string, productId: string, data: SupplierQuoteInput & { id?: string }): Promise<SupplierQuote> {
    if (!(await this.getProduct(workspaceId, productId))) throw new Error("Product not found");
    const { id, ...fields } = data;
    if (id) {
      const { count } = await this.prisma.supplierQuote.updateMany({ where: { id, workspaceId, productId }, data: fields });
      if (!count) throw new Error("Quote not found");
      return toQuote((await this.prisma.supplierQuote.findUnique({ where: { id } }))!);
    }
    return toQuote(await this.prisma.supplierQuote.create({ data: { workspaceId, productId, ...fields } }));
  }

  async deleteSupplierQuote(workspaceId: string, quoteId: string) {
    await this.prisma.supplierQuote.deleteMany({ where: { id: quoteId, workspaceId } });
  }

  /* ---------------------------------- appointments ---------------------------------- */

  async listAppointments(workspaceId: string, range?: { from?: string; to?: string }): Promise<Appointment[]> {
    const rows = await this.prisma.appointment.findMany({
      where: { workspaceId, startsAt: { ...(range?.from ? { gte: new Date(range.from) } : {}), ...(range?.to ? { lt: new Date(range.to) } : {}) } },
      orderBy: { startsAt: "asc" },
    });
    return rows.map(toAppointment);
  }

  async createAppointment(workspaceId: string, data: AppointmentInput): Promise<Appointment> {
    if (!(await this.getCustomer(workspaceId, data.customerId))) throw new Error("Customer not found");
    return toAppointment(await this.prisma.appointment.create({ data: { workspaceId, ...data, startsAt: new Date(data.startsAt) } }));
  }

  async updateAppointment(workspaceId: string, appointmentId: string, data: AppointmentUpdate): Promise<Appointment | null> {
    if (data.customerId && !(await this.getCustomer(workspaceId, data.customerId))) throw new Error("Customer not found");
    const { startsAt, remindedAt, ...rest } = data;
    const { count } = await this.prisma.appointment.updateMany({
      where: { id: appointmentId, workspaceId },
      data: {
        ...rest,
        ...(startsAt ? { startsAt: new Date(startsAt) } : {}),
        ...(remindedAt !== undefined ? { remindedAt: remindedAt ? new Date(remindedAt) : null } : {}),
      },
    });
    if (!count) return null;
    const row = await this.prisma.appointment.findUnique({ where: { id: appointmentId } });
    return row ? toAppointment(row) : null;
  }

  async deleteAppointment(workspaceId: string, appointmentId: string) {
    await this.prisma.appointment.deleteMany({ where: { id: appointmentId, workspaceId } });
  }

  async listTrendSignals(filter: { regions?: string[]; source?: TrendSignalSource; seenSince?: Date }): Promise<TrendSignal[]> {
    const rows = await this.prisma.trendSignal.findMany({
      where: {
        ...(filter.regions ? { region: { in: filter.regions } } : {}),
        ...(filter.source ? { source: filter.source } : {}),
        ...(filter.seenSince ? { lastSeenAt: { gte: filter.seenSince } } : {}),
      },
      include: { observations: { orderBy: { observedAt: "asc" } } },
      orderBy: { lastSeenAt: "desc" },
    });
    return rows.map(toTrendSignal);
  }

  async recordTrendSignals(signals: TrendSignalInput[], observedAt: Date) {
    let created = 0;
    let updated = 0;
    // A few upserts at a time: each is a round trip (or several) to the database, and one fetch
    // run can store dozens of signals within the cron route's time limit.
    const BATCH = 5;
    for (let i = 0; i < signals.length; i += BATCH) {
      const rows = await Promise.all(signals.slice(i, i + BATCH).map((input) => this.upsertTrendSignal(input, observedAt)));
      for (const row of rows) {
        if (row.firstSeenAt.getTime() === observedAt.getTime()) created++;
        else updated++;
      }
    }
    return { created, updated };
  }

  private upsertTrendSignal(input: TrendSignalInput, observedAt: Date) {
    const fields = {
      title: input.title,
      kind: input.kind,
      language: input.language,
      traffic: input.traffic,
      newsItems: input.newsItems as unknown as Prisma.InputJsonValue,
      imageUrl: input.imageUrl ?? null,
      eventDate: input.eventDate ? new Date(input.eventDate) : null,
      topic: input.topic ?? null,
    };
    const observation = { create: { observedAt, traffic: input.traffic } };
    return this.prisma.trendSignal.upsert({
      where: { source_key_region: { source: input.source, key: input.key, region: input.region } },
      create: { ...fields, source: input.source, key: input.key, region: input.region, firstSeenAt: observedAt, lastSeenAt: observedAt, observations: observation },
      update: { ...fields, lastSeenAt: observedAt, seenCount: { increment: 1 }, observations: observation },
      select: { firstSeenAt: true },
    });
  }

  async pruneTrendSignals(cutoff: Date) {
    const today = new Date(new Date().toISOString().slice(0, 10));
    const [signals] = await this.prisma.$transaction([
      this.prisma.trendSignal.deleteMany({ where: { lastSeenAt: { lt: cutoff }, OR: [{ eventDate: null }, { eventDate: { lt: today } }] } }),
      this.prisma.trendObservation.deleteMany({ where: { observedAt: { lt: cutoff } } }),
    ]);
    return signals.count;
  }

  async listAllWorkspaces(): Promise<Workspace[]> {
    const rows = await this.prisma.workspace.findMany({ orderBy: { createdAt: "asc" } });
    return rows.map(toWorkspace);
  }

  async replaceLiveTrends(workspaceId: string, trends: LiveTrendInput[]) {
    await this.prisma.$transaction([
      this.prisma.trend.deleteMany({ where: { workspaceId, origin: "live" } }),
      this.prisma.trend.createMany({
        data: trends.map((t) => ({
          workspaceId,
          origin: "live",
          signalId: t.signalId,
          expiresAt: new Date(t.expiresAt),
          name: t.name,
          type: t.type,
          description: t.description,
          trendScore: t.trendScore,
          growthRate: t.growthRate,
          competition: t.competition,
          industryRelevance: t.industryRelevance,
          opportunityScore: t.opportunityScore,
          label: t.label,
          volume: t.volume,
          history: t.history,
          platforms: t.platforms,
          peakWindow: t.peakWindow ?? null,
          contentIdeas: t.contentIdeas,
          ...(t.hinglish ? { hinglish: t.hinglish } : {}),
          relatedHashtags: t.relatedHashtags,
        })),
      }),
    ]);
  }

  async getWorkspaceLocation(workspaceId: string): Promise<WorkspaceLocation | null> {
    const row = await this.prisma.workspaceLocation.findFirst({ where: { workspaceId, isPrimary: true }, orderBy: { updatedAt: "desc" } });
    return row ? toWorkspaceLocation(row) : null;
  }

  async saveWorkspaceLocation(workspaceId: string, input: WorkspaceLocationInput): Promise<WorkspaceLocation> {
    const { confirmedAt, ...rest } = input;
    const data = { ...rest, isPrimary: true, confirmedAt: confirmedAt ? new Date(confirmedAt) : null };
    const existing = await this.prisma.workspaceLocation.findFirst({ where: { workspaceId, isPrimary: true }, select: { id: true } });
    const row = existing
      ? await this.prisma.workspaceLocation.update({ where: { id: existing.id }, data })
      : await this.prisma.workspaceLocation.create({ data: { ...data, workspaceId } });
    return toWorkspaceLocation(row);
  }

  async listWorkspaceLocations(): Promise<WorkspaceLocation[]> {
    return (await this.prisma.workspaceLocation.findMany({ where: { isPrimary: true } })).map(toWorkspaceLocation);
  }

  async listLocalEvents(): Promise<LocalEvent[]> {
    const rows = await this.prisma.localEvent.findMany();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      aliases: r.aliases,
      kind: r.kind as LocalEvent["kind"],
      states: r.states,
      cities: r.cities,
      startDate: r.startDate,
      endDate: r.endDate,
      year: r.year,
      leadDays: r.leadDays,
      peakDays: r.peakDays,
      industryAffinity: (r.industryAffinity ?? {}) as Record<string, number>,
      sensitivity: r.sensitivity === "solemn" ? "solemn" : "celebration",
      source: r.source,
    }));
  }

  async saveLocalEvents(events: LocalEvent[]) {
    for (const e of events) {
      const data = { ...e, industryAffinity: e.industryAffinity as Prisma.InputJsonValue };
      await this.prisma.localEvent.upsert({ where: { id: e.id }, create: data, update: data });
    }
  }

  async getSourceHealth(source: string, region: string, day: string): Promise<SourceHealthDay | null> {
    const row = await this.prisma.sourceHealthDaily.findUnique({ where: { source_region_day: { source, region, day } } });
    return row ? toSourceHealth(row) : null;
  }

  async saveSourceHealth(row: SourceHealthDay) {
    const data = { ...row, latencySamples: row.latencySamples as Prisma.InputJsonValue };
    await this.prisma.sourceHealthDaily.upsert({ where: { source_region_day: { source: row.source, region: row.region, day: row.day } }, create: data, update: data });
  }

  async listSourceHealth(sinceDay: string): Promise<SourceHealthDay[]> {
    return (await this.prisma.sourceHealthDaily.findMany({ where: { day: { gte: sinceDay } } })).map(toSourceHealth);
  }

  /* ---------------------------------- publishing ---------------------------------- */

  async listPublications(workspaceId: string, filter: { generationId?: string; limit?: number } = {}): Promise<Publication[]> {
    const rows = await this.prisma.publication.findMany({
      where: { workspaceId, ...(filter.generationId ? { generationId: filter.generationId } : {}) },
      orderBy: { createdAt: "desc" },
      take: filter.limit ?? 100,
    });
    return rows.map(toPublication);
  }

  async getPublication(workspaceId: string, publicationId: string): Promise<Publication | null> {
    const row = await this.prisma.publication.findFirst({ where: { id: publicationId, workspaceId } });
    return row ? toPublication(row) : null;
  }

  async createPublication(workspaceId: string, data: PublicationCreate): Promise<Publication> {
    const row = await this.prisma.publication.create({
      data: {
        workspaceId,
        generationId: data.generationId,
        assetId: data.assetId,
        platform: data.platform,
        provider: data.provider,
        caption: data.caption,
        hashtags: data.hashtags,
        scheduledFor: data.scheduledFor ? new Date(data.scheduledFor) : null,
        predictedScore: data.predictedScore ?? null,
      },
    });
    return toPublication(row);
  }

  async updatePublication(workspaceId: string, publicationId: string, data: PublicationUpdate): Promise<Publication | null> {
    const { publishedAt, scheduledFor, ...rest } = data;
    const { count } = await this.prisma.publication.updateMany({
      where: { id: publicationId, workspaceId },
      data: {
        ...rest,
        ...(publishedAt !== undefined ? { publishedAt: publishedAt ? new Date(publishedAt) : null } : {}),
        ...(scheduledFor !== undefined ? { scheduledFor: scheduledFor ? new Date(scheduledFor) : null } : {}),
      },
    });
    return count ? this.getPublication(workspaceId, publicationId) : null;
  }

  async listPublicationsToSync(since: Date): Promise<Publication[]> {
    const rows = await this.prisma.publication.findMany({
      where: { status: { in: ["published", "scheduled"] }, externalId: { not: null }, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(toPublication);
  }

  async listSocialConnections(workspaceId: string): Promise<SocialConnection[]> {
    const rows = await this.prisma.socialConnection.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" } });
    return rows.map(toConnection);
  }

  async getSocialConnection(workspaceId: string, provider: string): Promise<SocialConnectionRecord | null> {
    const row = await this.prisma.socialConnection.findUnique({ where: { workspaceId_provider: { workspaceId, provider } } });
    return row ? { ...toConnection(row), secretEnc: row.secretEnc } : null;
  }

  async saveSocialConnection(workspaceId: string, data: { provider: string; label: string; secretEnc: string }): Promise<SocialConnection> {
    const row = await this.prisma.socialConnection.upsert({
      where: { workspaceId_provider: { workspaceId, provider: data.provider } },
      create: { workspaceId, provider: data.provider, label: data.label, secretEnc: data.secretEnc },
      update: { label: data.label, secretEnc: data.secretEnc, status: "active" },
    });
    return toConnection(row);
  }

  async deleteSocialConnection(workspaceId: string, provider: string): Promise<void> {
    await this.prisma.socialConnection.deleteMany({ where: { workspaceId, provider } });
  }

  async listAiSecrets(workspaceId: string): Promise<WorkspaceAiSecret[]> {
    const rows = await this.prisma.workspaceAiSecret.findMany({ where: { workspaceId }, orderBy: { provider: "asc" } });
    return rows.map(toAiSecret);
  }

  async getAiSecretRecords(workspaceId: string): Promise<WorkspaceAiSecretRecord[]> {
    const rows = await this.prisma.workspaceAiSecret.findMany({ where: { workspaceId }, orderBy: { provider: "asc" } });
    return rows.map((r) => ({ ...toAiSecret(r), secretEnc: r.secretEnc }));
  }

  async saveAiSecret(workspaceId: string, data: { provider: WorkspaceAiSecret["provider"]; secretEnc: string; last4: string; updatedById?: string | null }): Promise<WorkspaceAiSecret> {
    const row = await this.prisma.workspaceAiSecret.upsert({
      where: { workspaceId_provider: { workspaceId, provider: data.provider } },
      create: { workspaceId, provider: data.provider, secretEnc: data.secretEnc, last4: data.last4, updatedById: data.updatedById ?? null },
      update: { secretEnc: data.secretEnc, last4: data.last4, updatedById: data.updatedById ?? null },
    });
    return toAiSecret(row);
  }

  async deleteAiSecret(workspaceId: string, provider: WorkspaceAiSecret["provider"]): Promise<void> {
    await this.prisma.workspaceAiSecret.deleteMany({ where: { workspaceId, provider } });
  }

  async upsertPublishedPost(workspaceId: string, post: Omit<Post, "id" | "workspaceId"> & { externalId: string }): Promise<Post> {
    const data = {
      title: post.title,
      caption: post.caption,
      platform: post.platform,
      format: post.format,
      category: post.category,
      thumbnailColor: post.thumbnailColor,
      thumbnailEmoji: post.thumbnailEmoji,
      hashtags: post.hashtags,
      publishedAt: new Date(post.publishedAt),
      hour: post.hour,
      reach: post.reach,
      impressions: post.impressions,
      likes: post.likes,
      comments: post.comments,
      shares: post.shares,
      saves: post.saves,
      views: post.views ?? null,
      engagementRate: post.engagementRate,
      performanceScore: post.performanceScore,
      hookStrength: post.hookStrength,
      generationId: post.generationId ?? null,
      metricsUpdatedAt: post.metricsUpdatedAt ? new Date(post.metricsUpdatedAt) : null,
    };
    const row = await this.prisma.post.upsert({
      where: { workspaceId_externalId: { workspaceId, externalId: post.externalId } },
      create: { workspaceId, externalId: post.externalId, ...data },
      update: data,
    });
    return toPost(row);
  }
}

/** The stored Hinglish wording of a trend, or undefined when the column is empty or not the expected shape. */
function toTrendHinglish(value: unknown): TrendHinglish | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { name, description, contentIdeas } = value as Record<string, unknown>;
  if (typeof name !== "string" || typeof description !== "string" || !Array.isArray(contentIdeas) || !contentIdeas.every((i) => typeof i === "string")) return undefined;
  return { name, description, contentIdeas };
}

function toWorkspace(w: WorkspaceRow): Workspace {
  return {
    id: w.id,
    name: w.name,
    industry: w.industry as Industry,
    location: w.location,
    description: w.description,
    handle: w.handle,
    followers: w.followers,
    platforms: w.platforms as Platform[],
    timezone: w.timezone,
    plan: w.plan,
    brand: {
      services: w.services,
      targetAudience: w.targetAudience,
      usp: w.usp,
      goals: w.goals,
      tone: w.tone as Tone,
      voice: w.ttsVoice,
      musicEnabled: w.musicEnabled,
      language: w.language,
      colors: w.brandColors,
      headingFont: w.headingFont as BrandFont,
      bodyFont: w.bodyFont as BrandFont,
      guidelines: w.brandGuidelines,
      logoAssetId: w.logoAssetId,
    },
    details: normalizeDetails(w.details),
  };
}

/** Maps a (partial) BrandProfile to Workspace columns, skipping fields that are not provided. */
function brandToColumns(b: Partial<BrandProfile>) {
  return {
    ...(b.services !== undefined ? { services: b.services } : {}),
    ...(b.targetAudience !== undefined ? { targetAudience: b.targetAudience } : {}),
    ...(b.usp !== undefined ? { usp: b.usp } : {}),
    ...(b.goals !== undefined ? { goals: b.goals } : {}),
    ...(b.tone !== undefined ? { tone: b.tone } : {}),
    ...(b.voice !== undefined ? { ttsVoice: b.voice } : {}),
    ...(b.musicEnabled !== undefined ? { musicEnabled: b.musicEnabled } : {}),
    ...(b.language !== undefined ? { language: b.language } : {}),
    ...(b.colors !== undefined ? { brandColors: b.colors } : {}),
    ...(b.headingFont !== undefined ? { headingFont: b.headingFont } : {}),
    ...(b.bodyFont !== undefined ? { bodyFont: b.bodyFont } : {}),
    ...(b.guidelines !== undefined ? { brandGuidelines: b.guidelines } : {}),
    ...(b.logoAssetId !== undefined ? { logoAssetId: b.logoAssetId } : {}),
  };
}

function toAsset(a: AssetRow): Asset {
  return {
    id: a.id,
    workspaceId: a.workspaceId,
    type: a.type as AssetType,
    source: a.source as AssetSource,
    storagePath: a.storagePath,
    mimeType: a.mimeType,
    width: a.width,
    height: a.height,
    bytes: a.bytes,
    durationSec: a.durationSec,
    posterPath: a.posterPath,
    description: a.description,
    tags: a.tags,
    attribution: a.attribution,
    usageCount: a.usageCount,
    lastUsedAt: a.lastUsedAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
  };
}

function toGeneration(g: GenerationRow): ContentGeneration {
  return {
    id: g.id,
    workspaceId: g.workspaceId,
    createdById: g.createdById,
    parentId: g.parentId,
    version: g.version,
    format: g.format as GenerationFormat,
    input: g.input as unknown as GenerationInput,
    status: g.status as GenerationStatus,
    currentStage: g.currentStage as GenerationStage | null,
    stages: (g.stages ?? {}) as ContentGeneration["stages"],
    outputAssetId: g.outputAssetId,
    error: g.error,
    costUsd: g.costUsd,
    createdAt: g.createdAt.toISOString(),
    updatedAt: g.updatedAt.toISOString(),
    completedAt: g.completedAt?.toISOString() ?? null,
  };
}

function toBrief(b: BriefRow): CoworkerBrief {
  return {
    id: b.id,
    workspaceId: b.workspaceId,
    status: b.status as CoworkerBrief["status"],
    content: b.content ?? null,
    sources: (Array.isArray(b.sources) ? b.sources : []) as unknown as WebSource[],
    provider: b.provider,
    error: b.error,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}

function toSourceHealth(r: SourceHealthRow): SourceHealthDay {
  return {
    source: r.source,
    region: r.region,
    day: r.day,
    attempts: r.attempts,
    ok: r.ok,
    empty: r.empty,
    error: r.error,
    http429: r.http429,
    latencySamples: Array.isArray(r.latencySamples) ? (r.latencySamples as number[]) : [],
    p50Ms: r.p50Ms,
    p95Ms: r.p95Ms,
    itemCount: r.itemCount,
  };
}

function toWorkspaceLocation(r: WorkspaceLocationRow): WorkspaceLocation {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    isPrimary: r.isPrimary,
    countryCode: r.countryCode,
    stateCode: r.stateCode,
    stateName: r.stateName,
    district: r.district ?? undefined,
    city: r.city,
    cityCanonical: r.cityCanonical,
    locality: r.locality ?? undefined,
    pincode: r.pincode ?? undefined,
    lat: r.lat ?? undefined,
    lng: r.lng ?? undefined,
    geoSource: r.geoSource,
    customerLanguages: r.customerLanguages,
    serviceRadiusKm: r.serviceRadiusKm,
    confirmedAt: r.confirmedAt?.toISOString() ?? null,
  };
}

function toCustomer(c: CustomerRow): Customer {
  return {
    id: c.id,
    workspaceId: c.workspaceId,
    name: c.name,
    phone: c.phone,
    email: c.email,
    notes: c.notes,
    tags: c.tags,
    consentAt: c.consentAt?.toISOString() ?? null,
    consentNote: c.consentNote,
    accessToken: c.accessToken,
    lastSeenAt: c.lastSeenAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

function toCustomerMessage(m: CustomerMessageRow): CustomerMessage {
  return {
    id: m.id,
    workspaceId: m.workspaceId,
    customerId: m.customerId,
    kind: m.kind as CustomerMessageKind,
    sender: m.sender as CustomerMessageSender,
    title: m.title,
    body: m.body,
    data: (m.data && typeof m.data === "object" && !Array.isArray(m.data) ? m.data : {}) as Record<string, unknown>,
    createdById: m.createdById,
    readAt: m.readAt?.toISOString() ?? null,
    createdAt: m.createdAt.toISOString(),
  };
}

function toAssistant(a: AssistantRow): AssistantSettings {
  return { workspaceId: a.workspaceId, enabled: a.enabled, name: a.name, greeting: a.greeting, instructions: a.instructions, updatedAt: a.updatedAt.toISOString() };
}

function toProduct(p: ProductRow): Product {
  return { ...p, createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString() };
}

function toQuote(q: QuoteRow): SupplierQuote {
  return { ...q, updatedAt: q.updatedAt.toISOString() };
}

function toAppointment(a: AppointmentRow): Appointment {
  return {
    ...a,
    status: a.status as AppointmentStatus,
    startsAt: a.startsAt.toISOString(),
    remindedAt: a.remindedAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

function toTrendSignal(r: SignalRow & { observations: ObservationRow[] }): TrendSignal {
  return {
    id: r.id,
    source: r.source as TrendSignalSource,
    key: r.key,
    title: r.title,
    kind: r.kind as TrendSignalKind,
    region: r.region,
    language: r.language,
    traffic: r.traffic,
    newsItems: (r.newsItems ?? []) as unknown as TrendNewsItem[],
    imageUrl: r.imageUrl,
    eventDate: r.eventDate?.toISOString().slice(0, 10) ?? null,
    topic: r.topic,
    firstSeenAt: r.firstSeenAt.toISOString(),
    lastSeenAt: r.lastSeenAt.toISOString(),
    seenCount: r.seenCount,
    observations: r.observations.map((o) => ({ observedAt: o.observedAt.toISOString(), traffic: o.traffic })),
  };
}

function toPost(r: PostRow): Post {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    title: r.title,
    caption: r.caption,
    platform: r.platform as Platform,
    format: r.format as ContentFormat,
    category: r.category as ContentCategory,
    thumbnailColor: r.thumbnailColor,
    thumbnailEmoji: r.thumbnailEmoji,
    hashtags: r.hashtags,
    publishedAt: r.publishedAt.toISOString(),
    hour: r.hour,
    reach: r.reach,
    impressions: r.impressions,
    likes: r.likes,
    comments: r.comments,
    shares: r.shares,
    saves: r.saves,
    views: r.views ?? undefined,
    engagementRate: r.engagementRate,
    performanceScore: r.performanceScore,
    hookStrength: r.hookStrength,
    generationId: r.generationId,
    externalId: r.externalId,
    metricsUpdatedAt: r.metricsUpdatedAt?.toISOString() ?? null,
  };
}

function toPublication(r: PublicationRow): Publication {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    generationId: r.generationId,
    assetId: r.assetId,
    platform: r.platform as Platform,
    provider: r.provider,
    status: r.status as PublicationStatus,
    caption: r.caption,
    hashtags: r.hashtags,
    scheduledFor: r.scheduledFor?.toISOString() ?? null,
    externalId: r.externalId,
    permalink: r.permalink,
    attempts: r.attempts,
    error: r.error,
    predictedScore: r.predictedScore,
    publishedAt: r.publishedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function toConnection(r: ConnectionRow): SocialConnection {
  return { id: r.id, workspaceId: r.workspaceId, provider: r.provider, label: r.label, status: r.status === "error" ? "error" : "active", createdAt: r.createdAt.toISOString() };
}

function toAiSecret(r: AiSecretRow): WorkspaceAiSecret {
  return { workspaceId: r.workspaceId, provider: r.provider as WorkspaceAiSecret["provider"], last4: r.last4, updatedAt: r.updatedAt.toISOString() };
}
