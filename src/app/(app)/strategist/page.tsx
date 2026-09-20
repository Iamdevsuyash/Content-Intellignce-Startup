import { Suspense } from "react";
import type { Metadata } from "next";
import { StrategistChat } from "@/components/strategist/strategist-chat";
import { computeSummary } from "@/lib/analytics/aggregate";
import { getRepository } from "@/lib/data";
import { requireWorkspace } from "@/lib/auth/session";
import StrategistLoading from "./loading";

export const metadata: Metadata = { title: "AI Strategist" };

export default async function StrategistPage() {
  const { workspace } = await requireWorkspace();
  const repo = await getRepository();
  const [posts, metrics, trends] = await Promise.all([
    repo.listPosts(workspace!.id),
    repo.listMetrics(workspace!.id),
    repo.listTrends(workspace!.id),
  ]);
  if (!workspace) throw new Error("Workspace missing");
  const summary = computeSummary(metrics, posts, "30d");
  const topTrend = [...trends].sort((a, b) => b.opportunityScore - a.opportunityScore)[0];

  return (
    <Suspense fallback={<StrategistLoading />}>
      <StrategistChat
        workspaceName={workspace.name}
        stats={{
          followers: summary.followers,
          reach: summary.totalReach,
          reachDelta: summary.reachDelta,
          engagementRate: summary.engagementRate,
          contentScore: summary.contentScore,
          topTrend: topTrend ? { name: topTrend.name, score: topTrend.opportunityScore, label: topTrend.label } : null,
        }}
      />
    </Suspense>
  );
}
