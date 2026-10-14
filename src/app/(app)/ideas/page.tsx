import type { Metadata } from "next";
import { IdeasBoard, type IdeaCard } from "@/components/ideas/ideas-board";
import { accountSignals } from "@/lib/analytics/aggregate";
import { calibrationFor } from "@/lib/analytics/calibrate";
import { learnedFromPosts } from "@/lib/analytics/learned";
import { getRepository } from "@/lib/data";
import { requireWorkspace } from "@/lib/auth/session";
import { getT } from "@/lib/i18n/server";
import { getVertical, seasonalTopics } from "@/lib/verticals";
import { computePerformanceScore, inferCategory } from "@/lib/scoring/performance-score";
import type { ContentFormat } from "@/lib/types";
import { describeVideoRenderer } from "@/lib/video";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nav.ideas") };
}

export default async function IdeasPage() {
  const { workspace } = await requireWorkspace();
  const repo = await getRepository();
  const [posts, trends, videoRenderer] = await Promise.all([
    repo.listPosts(workspace!.id),
    repo.listTrends(workspace!.id),
    describeVideoRenderer(),
  ]);
  const signals = accountSignals(posts);
  const calibration = await calibrationFor(workspace!.id, posts);
  const industry = workspace?.industry ?? "healthcare-dental";
  const { t, locale } = await getT();
  // Clinics are not offered promotional, testimonial or before-after ideas (advertising rules).
  const hidden = new Set(getVertical(industry).hiddenCategories);

  const ideas: IdeaCard[] = [...trends]
    .sort((a, b) => b.opportunityScore - a.opportunityScore)
    .flatMap((t) =>
      t.contentIdeas.map((title, i) => {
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
          trendId: t.id,
          trendName: t.name,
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
      }),
    )
    .filter((idea) => !hidden.has(idea.category))
    .sort((a, b) => b.score - a.score);

  return (
    <IdeasBoard
      ideas={ideas}
      trends={trends.map((t) => ({ id: t.id, name: t.name, label: t.label, opportunityScore: t.opportunityScore, platforms: t.platforms }))}
      videoAvailable={videoRenderer.available}
      seasonal={{ title: t("generator.seasonTitle"), topics: seasonalTopics(industry, new Date(), 4).map((s) => s.topic[locale]) }}
    />
  );
}
