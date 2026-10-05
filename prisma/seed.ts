/**
 * Seeds PostgreSQL with the same deterministic demo dataset used by Demo Mode.
 * Run: npm run db:seed  (requires DATABASE_URL)
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { getDemoDataset } from "../src/lib/demo/seed";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL must be set to seed the database");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  const ds = getDemoDataset();

  await prisma.workspace.deleteMany({ where: { id: ds.workspace.id } });
  await prisma.trend.deleteMany({ where: { OR: [{ workspaceId: ds.workspace.id }, { workspaceId: null }] } });

  await prisma.workspace.create({
    data: {
      id: ds.workspace.id,
      name: ds.workspace.name,
      industry: ds.workspace.industry,
      location: ds.workspace.location,
      description: ds.workspace.description,
      handle: ds.workspace.handle,
      followers: ds.workspace.followers,
      platforms: ds.workspace.platforms,
      timezone: ds.workspace.timezone,
      services: ds.workspace.brand.services,
      targetAudience: ds.workspace.brand.targetAudience,
      usp: ds.workspace.brand.usp,
      goals: ds.workspace.brand.goals,
      tone: ds.workspace.brand.tone,
      language: ds.workspace.brand.language,
      brandColors: ds.workspace.brand.colors,
      headingFont: ds.workspace.brand.headingFont,
      bodyFont: ds.workspace.brand.bodyFont,
      brandGuidelines: ds.workspace.brand.guidelines,
    },
  });

  await prisma.post.createMany({
    data: ds.posts.map((p) => ({
      id: p.id,
      workspaceId: p.workspaceId,
      title: p.title,
      caption: p.caption,
      platform: p.platform,
      format: p.format,
      category: p.category,
      thumbnailColor: p.thumbnailColor,
      thumbnailEmoji: p.thumbnailEmoji,
      hashtags: p.hashtags,
      publishedAt: new Date(p.publishedAt),
      hour: p.hour,
      reach: p.reach,
      impressions: p.impressions,
      likes: p.likes,
      comments: p.comments,
      shares: p.shares,
      saves: p.saves,
      views: p.views ?? null,
      engagementRate: p.engagementRate,
      performanceScore: p.performanceScore,
      hookStrength: p.hookStrength,
    })),
  });

  await prisma.dailyMetric.createMany({
    data: ds.metrics.map((m) => ({ workspaceId: ds.workspace.id, ...m, date: new Date(m.date) })),
  });

  await prisma.trend.createMany({
    data: ds.trends.map((t) => ({
      id: t.id,
      workspaceId: ds.workspace.id,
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
      relatedHashtags: t.relatedHashtags,
    })),
  });

  for (const c of ds.competitors) {
    await prisma.competitor.create({
      data: {
        id: c.id,
        workspaceId: c.workspaceId,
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
        addedAt: new Date(c.addedAt),
        posts: {
          create: c.recentPosts.map((p) => ({
            id: p.id,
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
  }

  await prisma.calendarItem.createMany({
    data: ds.calendar.map((i) => ({
      id: i.id,
      workspaceId: i.workspaceId,
      title: i.title,
      date: new Date(i.date),
      time: i.time ?? null,
      platform: i.platform,
      format: i.format,
      category: i.category,
      status: i.status,
      notes: i.notes ?? null,
      predictedScore: i.predictedScore ?? null,
      source: i.source,
    })),
  });

  console.log(`Seeded ${ds.posts.length} posts, ${ds.metrics.length} daily metrics, ${ds.trends.length} trends, ${ds.competitors.length} competitors, ${ds.calendar.length} calendar items.`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
