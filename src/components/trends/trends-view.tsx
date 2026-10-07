"use client";

import { useMemo, useState } from "react";
import { Loader2, Sparkles, TrendingUp } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { callAI, type AIMeta } from "@/lib/ai/browser";
import type { TrendDiscovery } from "@/lib/ai/schemas";
import type { Trend, TrendLabel, TrendType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LiveTrendsPanel } from "./live-trends";
import { OpportunityMap } from "./opportunity-map";
import { TopIdeasPanel } from "./top-ideas";
import { TrendCard } from "./trend-card";
import { TrendSheet } from "./trend-sheet";

type TypeFilter = "all" | TrendType;
type SortKey = "opportunity" | "score" | "growth" | "competition";

const TYPE_FILTERS: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "topic", label: "Topics" },
  { value: "hashtag", label: "Hashtags" },
  { value: "format", label: "Reel formats" },
  { value: "industry", label: "Industry trends" },
  { value: "seasonal", label: "Seasonal" },
];

const LABEL_ORDER: TrendLabel[] = ["Exploding", "Early Opportunity", "Growing", "Rising"];
const LABEL_TONE: Record<TrendLabel, string> = {
  Exploding: "text-destructive bg-destructive/10 border-destructive/25",
  "Early Opportunity": "text-success bg-success/10 border-success/25",
  Growing: "text-primary bg-primary/10 border-primary/25",
  Rising: "text-chart-2 bg-chart-2/10 border-chart-2/25",
};

export function TrendsView({ trends, industryLabel, initialTrendId }: { trends: Trend[]; industryLabel: string; initialTrendId?: string }) {
  const [type, setType] = useState<TypeFilter>("all");
  const [labelFilter, setLabelFilter] = useState<TrendLabel | null>(null);
  const [sort, setSort] = useState<SortKey>("opportunity");
  const [selected, setSelected] = useState<Trend | null>(() => (initialTrendId ? (trends.find((t) => t.id === initialTrendId) ?? null) : null));

  const [topLoading, setTopLoading] = useState(false);
  const [topResult, setTopResult] = useState<TrendDiscovery | null>(null);
  const [topMeta, setTopMeta] = useState<AIMeta | null>(null);
  const [topError, setTopError] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c: Record<TrendLabel, number> = { Exploding: 0, "Early Opportunity": 0, Growing: 0, Rising: 0 };
    trends.forEach((t) => (c[t.label] += 1));
    return c;
  }, [trends]);

  const visible = useMemo(() => {
    const list = trends.filter((t) => (type === "all" || t.type === type) && (!labelFilter || t.label === labelFilter));
    const sorters: Record<SortKey, (a: Trend, b: Trend) => number> = {
      opportunity: (a, b) => b.opportunityScore - a.opportunityScore,
      score: (a, b) => b.trendScore - a.trendScore,
      growth: (a, b) => b.growthRate - a.growthRate,
      competition: (a, b) => a.competition - b.competition,
    };
    return [...list].sort(sorters[sort]);
  }, [trends, type, labelFilter, sort]);

  const generateTop = async () => {
    setTopLoading(true);
    setTopError(null);
    try {
      const res = await callAI<TrendDiscovery>("/api/ai/trends", {});
      setTopResult(res.data);
      setTopMeta(res.meta);
    } catch (err) {
      setTopError(err instanceof Error ? err.message : "Could not generate ideas");
    } finally {
      setTopLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trend Discovery"
        description={`Trending topics, hashtags, reel formats and seasonal windows scored for ${industryLabel.replace("-", " / ")} — with AI content ideas for each.`}
        actions={
          <Button onClick={generateTop} disabled={topLoading} className="gap-1.5">
            {topLoading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            Generate ideas for top 5
          </Button>
        }
      />

      <LiveTrendsPanel />

      <div className="flex flex-wrap gap-2">
        {LABEL_ORDER.map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setLabelFilter((cur) => (cur === l ? null : l))}
            className={cn(
              "inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
              LABEL_TONE[l],
              labelFilter && labelFilter !== l && "opacity-45",
              labelFilter === l && "ring-2 ring-ring/40",
            )}
          >
            <span className="text-base font-semibold tabular leading-none">{counts[l]}</span>
            {l}
          </button>
        ))}
      </div>

      <TopIdeasPanel
        loading={topLoading}
        result={topResult}
        meta={topMeta}
        error={topError}
        trends={trends}
        onClose={() => {
          setTopResult(null);
          setTopError(null);
        }}
      />

      <OpportunityMap trends={visible} onSelect={setSelected} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1">
          {TYPE_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setType(f.value)}
              className={cn("rounded-md px-3 py-1.5 text-xs font-medium transition-colors", type === f.value ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>Sort by</span>
          <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
            <SelectTrigger size="sm" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="opportunity">Opportunity score</SelectItem>
              <SelectItem value="score">Trend score</SelectItem>
              <SelectItem value="growth">Growth rate</SelectItem>
              <SelectItem value="competition">Lowest competition</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="No trends match these filters"
          description="Try another type or clear the label filter."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setType("all");
                setLabelFilter(null);
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((t, i) => (
            <TrendCard key={t.id} trend={t} index={i} onOpen={setSelected} />
          ))}
        </div>
      )}

      <TrendSheet trend={selected} onOpenChange={(open) => !open && setSelected(null)} />
    </div>
  );
}
