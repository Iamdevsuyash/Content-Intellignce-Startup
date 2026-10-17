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
  TrendScan as TrendScanRow,
  Prisma,
  PrismaClient,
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
  TrendScan,
  TrendScanUpdate,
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
  Tone,
  Trend,
  TrendLabel,
  TrendType,
  User,
  Workspace,
  WorkspaceInput,
  WorkspaceRole,
  WorkspaceUpdate,
} from "@/lib/types";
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
    return rows.map((r) => ({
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
    }));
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

  async listTrends(workspaceId: string): Promise<Trend[]> {
    const rows = await this.prisma.trend.findMany({ where: { OR: [{ workspaceId }, { workspaceId: null }] }, orderBy: { opportunityScore: "desc" } });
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
      relatedHashtags: r.relatedHashtags,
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

  async upsertUser(data: { id: string; email: string; fullName?: string | null; avatarUrl?: string | null }): Promise<User> {
    const row = await this.prisma.user.upsert({
      where: { id: data.id },
      create: {
        id: data.id,
        email: data.email,
        fullName: data.fullName ?? null,
        avatarUrl: data.avatarUrl ?? null,
      },
      update: {
        email: data.email,
        ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
        ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl } : {}),
      },
    });
    return {
      id: row.id,
      email: row.email,
      fullName: row.fullName,
      avatarUrl: row.avatarUrl,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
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

  /* ---------------------------------- trend scans ---------------------------------- */

  async createTrendScan(workspaceId: string, location: string): Promise<TrendScan> {
    return toTrendScan(await this.prisma.trendScan.create({ data: { workspaceId, location } }));
  }

  async updateTrendScan(workspaceId: string, scanId: string, data: TrendScanUpdate): Promise<TrendScan | null> {
    const { count } = await this.prisma.trendScan.updateMany({
      where: { id: scanId, workspaceId },
      data: {
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.content !== undefined ? { content: data.content as Prisma.InputJsonValue } : {}),
        ...(data.provider !== undefined ? { provider: data.provider } : {}),
        ...(data.error !== undefined ? { error: data.error } : {}),
        ...(data.rankVersion !== undefined ? { rankVersion: data.rankVersion } : {}),
        ...(data.weightsVersion !== undefined ? { weightsVersion: data.weightsVersion } : {}),
        ...(data.weightsSnapshot !== undefined ? { weightsSnapshot: data.weightsSnapshot as Prisma.InputJsonValue } : {}),
      },
    });
    if (!count) return null;
    const row = await this.prisma.trendScan.findFirst({ where: { id: scanId, workspaceId } });
    return row ? toTrendScan(row) : null;
  }

  async getLatestTrendScan(workspaceId: string): Promise<TrendScan | null> {
    const row = await this.prisma.trendScan.findFirst({ where: { workspaceId }, orderBy: { createdAt: "desc" } });
    return row ? toTrendScan(row) : null;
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
      language: w.language,
      colors: w.brandColors,
      headingFont: w.headingFont as BrandFont,
      bodyFont: w.bodyFont as BrandFont,
      guidelines: w.brandGuidelines,
      logoAssetId: w.logoAssetId,
    },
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

function toTrendScan(s: TrendScanRow): TrendScan {
  return {
    id: s.id,
    workspaceId: s.workspaceId,
    status: s.status as TrendScan["status"],
    location: s.location,
    content: s.content ?? null,
    provider: s.provider,
    error: s.error,
    rankVersion: s.rankVersion,
    weightsVersion: s.weightsVersion,
    weightsSnapshot: s.weightsSnapshot ?? null,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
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
