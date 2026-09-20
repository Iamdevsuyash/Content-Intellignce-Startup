import type { PrismaClient } from "@prisma/client";
import type { CalendarItem, CalendarStatus, Competitor, ContentCategory, ContentFormat, DailyMetric, Industry, Platform, Post, Trend, TrendLabel, TrendType, User, Workspace, WorkspaceRole } from "@/lib/types";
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
    if (!w) return null;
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
    };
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

  async createWorkspace(userId: string, data: Omit<Workspace, "id">): Promise<Workspace> {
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

    return {
      id: created.id,
      name: created.name,
      industry: created.industry as Industry,
      location: created.location,
      description: created.description,
      handle: created.handle,
      followers: created.followers,
      platforms: created.platforms as Platform[],
      timezone: created.timezone,
    };
  }

  async updateWorkspace(workspaceId: string, data: Partial<Omit<Workspace, "id">>): Promise<Workspace> {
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
      },
    });
    return {
      id: updated.id,
      name: updated.name,
      industry: updated.industry as Industry,
      location: updated.location,
      description: updated.description,
      handle: updated.handle,
      followers: updated.followers,
      platforms: updated.platforms as Platform[],
      timezone: updated.timezone,
    };
  }

  async getUserWorkspaces(userId: string): Promise<Array<{ role: WorkspaceRole; workspace: Workspace }>> {
    const memberships = await this.prisma.workspaceMembership.findMany({
      where: { userId },
      include: { workspace: true },
      orderBy: { createdAt: "asc" },
    });
    return memberships.map((m) => ({
      role: m.role as WorkspaceRole,
      workspace: {
        id: m.workspace.id,
        name: m.workspace.name,
        industry: m.workspace.industry as Industry,
        location: m.workspace.location,
        description: m.workspace.description,
        handle: m.workspace.handle,
        followers: m.workspace.followers,
        platforms: m.workspace.platforms as Platform[],
        timezone: m.workspace.timezone,
      },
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
}
