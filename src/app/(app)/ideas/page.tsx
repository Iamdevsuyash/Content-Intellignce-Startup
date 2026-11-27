import type { Metadata } from "next";
import { IdeasBoard, type IdeaCard } from "@/components/ideas/ideas-board";
import { accountSignals } from "@/lib/analytics/aggregate";
import { calibrationFor } from "@/lib/analytics/calibrate";
import { learnedFromPosts } from "@/lib/analytics/learned";
import { getRepository } from "@/lib/data";
import { requireWorkspace } from "@/lib/auth/session";
import { topicSuggestions } from "@/components/generator/post/model";
import { compliantIdeas } from "@/lib/compliance";
import { mergeEvents, upcomingCelebrations } from "@/lib/trends/events";
import { placeOf, regionsForWorkspace, showsTrendsInHinglish } from "@/lib/trends/regions";
import { getT } from "@/lib/i18n/server";
import { getVertical, seasonalTopics } from "@/lib/verticals";
import { computePerformanceScore, inferCategory } from "@/lib/scoring/performance-score";
import type { ContentFormat, Workspace, WorkspaceLocation } from "@/lib/types";
import { describeVideoRenderer } from "@/lib/video";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nav.ideas") };
}

export default async function IdeasPage() {
  const ctx = await requireWorkspace();
  const workspace = ctx.workspace;
  if (!workspace) throw new Error("Workspace missing");
  const repo = await getRepository();
  const [posts, allTrends, videoRenderer, area] = await Promise.all([
    repo.listPosts(workspace.id),
    repo.listTrends(workspace.id),
    describeVideoRenderer(),
    repo.getWorkspaceLocation(workspace.id).catch(() => null),
  ]);
  // Seeded trends are demo data; a real business only sees what the trend matcher found for it.
  const trends = ctx.mode === "demo" ? allTrends : allTrends.filter((t) => t.origin === "live");
  const signals = accountSignals(posts);
  const calibration = await calibrationFor(workspace.id, posts);
  const industry = workspace.industry;
  const ruleset = workspace.details.compliance.ruleset;
  const { t, locale } = await getT();
  // Clinics are not offered promotional, testimonial or before-after ideas (advertising rules).
  const hidden = new Set(getVertical(industry).hiddenCategories);

  const ideas: IdeaCard[] = [...trends]
    .sort((a, b) => b.opportunityScore - a.opportunityScore)
    .flatMap((t) => {
      // Hinglish ideas pair with the English ones by position, so look each up before filtering.
      const hinglish = t.hinglish;
      const hinglishOf = new Map(t.contentIdeas.map((idea, i) => [idea, hinglish?.contentIdeas[i]]));
      return compliantIdeas(t.contentIdeas, ruleset).map((title, i) => {
        const format: ContentFormat = t.type === "format" ? "reel" : i === 1 ? "carousel" : t.platforms.includes("youtube") && i === 2 ? "video" : "reel";
        const category = t.type === "seasonal" ? "educational" : inferCategory(title);
        const platform = t.platforms[0] ?? "instagram";
        const result = computePerformanceScore({
          idea: title,
          platform,
          format,
          category,
          industry,
          postingHour: signals.bestHours[0] ?? 19,
          trends,
          accountSignals: signals,
          calibration,
        });
        return {
          id: `${t.id}_${i}`,
          title,
          titleHinglish: hinglishOf.get(title),
          trendId: t.id,
          trendName: t.name,
          trendNameHinglish: hinglish?.name,
          trendLabel: t.label,
          learned: learnedFromPosts(category, signals),
          format,
          platform,
          category,
          score: result.score,
          expectedReach: result.expectedReach.mid,
          why: result.factors
            .filter((f) => f.score >= 70)
            .slice(0, 2)
            .map((f) => f.explanation)
            .join(". "),
          opportunityScore: t.opportunityScore,
          growthRate: t.growthRate,
          source: "trend" as const,
          live: t.origin === "live",
        };
      });
    })
    .filter((idea) => !hidden.has(idea.category))
    .sort((a, b) => b.score - a.score);

  return (
    <IdeasBoard
      ideas={ideas}
      trends={trends.map((t) => ({ id: t.id, name: t.name, label: t.label, opportunityScore: t.opportunityScore, platforms: t.platforms }))}
      videoAvailable={videoRenderer.available}
      defaultIdeaLanguage={showsTrendsInHinglish(workspace, area) ? "hinglish" : "en"}
      seasonal={{ title: t("generator.seasonTitle"), topics: seasonalTopics(industry, new Date(), 4).map((s) => s.topic[locale]) }}
      starters={trends.length ? null : await starterTopics(workspace, area, t, locale)}
    />
  );
}

/**
 * Before the first trend match (a new business, or one the matcher found nothing for): the festivals
 * coming up where it is and topics from its own profile, so the page is never empty.
 */
async function starterTopics(workspace: Workspace, area: WorkspaceLocation | null, t: Awaited<ReturnType<typeof getT>>["t"], locale: "en" | "hi") {
  const repo = await getRepository();
  const extra = await repo.listLocalEvents().catch(() => []);
  // In Hindi, the festival's Devanagari name where the calendar has one.
  const nameOf = (e: { name: string; aliases: string[] }) => (locale === "hi" ? (e.aliases.find((a) => /[\u0900-\u097F]/.test(a)) ?? e.name) : e.name);
  const festivals = upcomingCelebrations(mergeEvents(extra), regionsForWorkspace(workspace, area), Date.now(), 3).map((e) => t("ideas.festivalTopic", { name: nameOf(e) }));
  const own = topicSuggestions(workspace.brand, [], 3, t("generator.form.ideaDifferent"));
  return { place: placeOf(workspace, area)?.city ?? workspace.location, topics: [...new Set([...festivals, ...own])] };
}
