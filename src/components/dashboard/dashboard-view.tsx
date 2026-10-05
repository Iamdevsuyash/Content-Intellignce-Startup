"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Activity, Eye, Gauge, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { buildSeries, computeSummary, fmtNum, sliceRange, type RangeKey } from "@/lib/analytics/aggregate";
import { FEATURES } from "@/lib/features";
import type { DailyMetric, Insight, Post, RecommendedAction } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AIInsightsPanel } from "./ai-insights";
import { ContentMix } from "./content-mix";
import { GrowthCharts } from "./growth-charts";
import { TopPosts } from "./top-posts";

interface Props {
  workspaceName: string;
  posts: Post[];
  metrics: DailyMetric[];
  initialInsights: Insight[];
  initialActions: RecommendedAction[];
}

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "180d", label: "6 months" },
];

export function DashboardView({ workspaceName, posts, metrics, initialInsights, initialActions }: Props) {
  const [range, setRange] = useState<RangeKey>("30d");

  const summary = useMemo(() => computeSummary(metrics, posts, range), [metrics, posts, range]);
  const series = useMemo(() => buildSeries(metrics, range), [metrics, range]);
  const spark = useMemo(() => {
    const { current } = sliceRange(metrics, range);
    const step = Math.max(1, Math.floor(current.length / 14));
    const pick = current.filter((_, i) => i % step === 0);
    return {
      reach: pick.map((m) => m.reach),
      engagement: pick.map((m) => (m.reach ? (m.engagement / m.reach) * 100 : 0)),
      followers: pick.map((m) => m.followerDelta),
    };
  }, [metrics, range]);
  const rangePosts = useMemo(() => {
    const { current } = sliceRange(metrics, range);
    const start = current[0]?.date ?? "";
    return posts.filter((p) => p.publishedAt.slice(0, 10) >= start);
  }, [metrics, posts, range]);
  const scoreSpark = useMemo(
    () =>
      [...rangePosts]
        .sort((a, b) => (a.publishedAt < b.publishedAt ? -1 : 1))
        .map((p) => p.performanceScore),
    [rangePosts],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Good evening, ${workspaceName.split(" ")[0]}`}
        description="Here's how your content is performing and what Sitare recommends next."
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-md border border-border bg-surface p-0.5">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setRange(r.key)}
                  className={cn(
                    "rounded-[5px] px-2.5 py-1 text-xs font-medium transition-colors",
                    range === r.key ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
            {FEATURES.calendar && (
              <Button asChild size="sm" variant="outline">
                <Link href="/calendar?generate=1">Generate strategy</Link>
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard index={0} label="Total Reach" value={fmtNum(summary.totalReach)} delta={summary.reachDelta} icon={Eye} spark={spark.reach} />
        <StatCard index={1} label="Engagement Rate" value={`${summary.engagementRate}%`} delta={summary.engagementDelta} deltaSuffix=" pts" icon={Activity} spark={spark.engagement} />
        <StatCard index={2} label="Follower Growth" value={`+${fmtNum(summary.followerGrowth)}`} delta={summary.followerGrowthDelta} icon={UserPlus} spark={spark.followers} hint={`${fmtNum(summary.followers)} total followers`} />
        <StatCard
          index={3}
          label="Content Performance Score"
          value={`${summary.contentScore}`}
          delta={summary.contentScoreDelta}
          deltaSuffix=" pts"
          icon={Gauge}
          spark={scoreSpark.length > 1 ? scoreSpark : undefined}
          hint={`${summary.postsThisPeriod} posts in period`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <GrowthCharts series={series} className="lg:col-span-2" />
        <TopPosts posts={rangePosts.length >= 3 ? rangePosts : posts} />
      </div>

      <AIInsightsPanel initialInsights={initialInsights} initialActions={initialActions} initialScore={summary.contentScore} />

      <ContentMix posts={posts} />
    </div>
  );
}
