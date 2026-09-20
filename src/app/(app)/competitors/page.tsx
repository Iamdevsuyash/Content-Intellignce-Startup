import type { Metadata } from "next";
import { CompetitorsView, type YouStats } from "@/components/competitors/competitors-view";
import { getRepository } from "@/lib/data";
import { requireWorkspace } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Competitors" };
export const dynamic = "force-dynamic";

export default async function CompetitorsPage() {
  const { workspace } = await requireWorkspace();
  const repo = await getRepository();
  const [posts, metrics, competitors] = await Promise.all([
    repo.listPosts(workspace!.id),
    repo.listMetrics(workspace!.id),
    repo.listCompetitors(workspace!.id),
  ]);
  if (!workspace) throw new Error("Workspace not found");

  const lastDate = metrics[metrics.length - 1]?.date ?? new Date().toISOString().slice(0, 10);
  const cutoff = new Date(lastDate + "T00:00:00Z");
  cutoff.setUTCDate(cutoff.getUTCDate() - 28);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  const recent = posts.filter((p) => p.publishedAt.slice(0, 10) >= cutoffStr);
  const avg = (arr: number[]) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0);
  const trendShare = posts.length ? posts.filter((p) => p.category === "trend").length / posts.length : 0;

  // Weekly follower samples (26 points) ending on the latest metric day
  const followerHistory: number[] = [];
  for (let i = 25; i >= 0; i--) {
    const idx = metrics.length - 1 - i * 7;
    followerHistory.push(metrics[Math.max(0, idx)]?.followers ?? workspace.followers);
  }

  const you: YouStats = {
    name: workspace.name,
    handle: workspace.handle,
    followers: workspace.followers,
    followerHistory,
    postsPerWeek: Math.round((recent.length / 4) * 10) / 10,
    avgEngagementRate: Math.round(avg(posts.map((p) => p.engagementRate)) * 10) / 10,
    avgReach: Math.round(avg(posts.map((p) => p.reach))),
    trendAdoption: Math.min(100, Math.round(trendShare * 100 * 4)),
    formatMix: (() => {
      const mix = { reel: 0, carousel: 0, image: 0, video: 0, story: 0, text: 0 };
      posts.forEach((p) => (mix[p.format] += 1));
      const total = Math.max(posts.length, 1);
      (Object.keys(mix) as (keyof typeof mix)[]).forEach((k) => (mix[k] = Math.round((mix[k] / total) * 100)));
      return mix;
    })(),
  };

  return <CompetitorsView initialCompetitors={competitors} you={you} />;
}
