"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowDown, ArrowUp, ArrowUpDown, Search, SlidersHorizontal, X } from "lucide-react";
import { CategoryBadge, FormatBadge, PlatformBadge, ScorePill } from "@/components/shared/badges";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PostThumb } from "@/components/shared/post-thumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtNum, fmtShort } from "@/lib/analytics/aggregate";
import { CATEGORY_META, CONTENT_CATEGORIES, CONTENT_FORMATS, FORMAT_META, PLATFORMS, PLATFORM_META, type Post } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AnalyticsCharts } from "./analytics-charts";
import { PostDetailSheet } from "./post-detail-sheet";

type NumericKey = "reach" | "likes" | "comments" | "shares" | "saves" | "engagementRate" | "performanceScore";
type SortKey = NumericKey | "publishedAt";
type DateRange = "all" | "30" | "90" | "180";

const NUMERIC_COLUMNS: { key: NumericKey; label: string; render: (p: Post) => string }[] = [
  { key: "reach", label: "Reach", render: (p) => fmtNum(p.reach) },
  { key: "likes", label: "Likes", render: (p) => fmtNum(p.likes) },
  { key: "comments", label: "Comments", render: (p) => fmtNum(p.comments) },
  { key: "shares", label: "Shares", render: (p) => fmtNum(p.shares) },
  { key: "saves", label: "Saves", render: (p) => fmtNum(p.saves) },
  { key: "engagementRate", label: "ER", render: (p) => `${p.engagementRate}%` },
];

const DATE_CHIPS: { key: DateRange; label: string }[] = [
  { key: "all", label: "All time" },
  { key: "30", label: "Last 30d" },
  { key: "90", label: "Last 90d" },
  { key: "180", label: "6 months" },
];

function daysAgo(iso: string, latest: string) {
  return Math.round((new Date(latest).getTime() - new Date(iso).getTime()) / 86400000);
}

export function AnalyticsView({ posts, initialPostId }: { posts: Post[]; initialPostId?: string }) {
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState("all");
  const [format, setFormat] = useState("all");
  const [category, setCategory] = useState("all");
  const [range, setRange] = useState<DateRange>("all");
  const [sortKey, setSortKey] = useState<SortKey>("publishedAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selected, setSelected] = useState<Post | null>(() => (initialPostId ? (posts.find((p) => p.id === initialPostId) ?? null) : null));

  const latest = useMemo(() => posts.reduce((m, p) => (p.publishedAt > m ? p.publishedAt : m), posts[0]?.publishedAt ?? ""), [posts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = posts.filter((p) => {
      if (platform !== "all" && p.platform !== platform) return false;
      if (format !== "all" && p.format !== format) return false;
      if (category !== "all" && p.category !== category) return false;
      if (range !== "all" && daysAgo(p.publishedAt, latest) > Number(range)) return false;
      if (q && !p.title.toLowerCase().includes(q) && !p.hashtags.some((h) => h.toLowerCase().includes(q.replace(/^#/, "")))) return false;
      return true;
    });
    return list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const cmp = typeof av === "string" && typeof bv === "string" ? (av < bv ? -1 : av > bv ? 1 : 0) : Number(av) - Number(bv);
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [posts, search, platform, format, category, range, latest, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const activeFilters = [platform !== "all", format !== "all", category !== "all", range !== "all", search.trim() !== ""].filter(Boolean).length;
  const reset = () => {
    setSearch("");
    setPlatform("all");
    setFormat("all");
    setCategory("all");
    setRange("all");
  };

  const totals = useMemo(
    () => ({
      reach: filtered.reduce((s, p) => s + p.reach, 0),
      saves: filtered.reduce((s, p) => s + p.saves, 0),
      er: filtered.length ? filtered.reduce((s, p) => s + p.engagementRate, 0) / filtered.length : 0,
      score: filtered.length ? filtered.reduce((s, p) => s + p.performanceScore, 0) / filtered.length : 0,
    }),
    [filtered],
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Content Analytics" description={`${posts.length} posts across ${new Set(posts.map((p) => p.platform)).size} platforms. Click any row to see why it performed.`} />

      <AnalyticsCharts posts={filtered.length ? filtered : posts} />

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search titles or #hashtags…" className="pl-8" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={platform} onValueChange={setPlatform}>
            <SelectTrigger className="w-[130px]" size="sm">
              <SelectValue placeholder="Platform" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All platforms</SelectItem>
              {PLATFORMS.map((p) => (
                <SelectItem key={p} value={p}>
                  {PLATFORM_META[p].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={format} onValueChange={setFormat}>
            <SelectTrigger className="w-[120px]" size="sm">
              <SelectValue placeholder="Format" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All formats</SelectItem>
              {CONTENT_FORMATS.map((f) => (
                <SelectItem key={f} value={f}>
                  {FORMAT_META[f].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="w-[150px]" size="sm">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {CONTENT_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {CATEGORY_META[c].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="inline-flex rounded-md border border-border bg-surface p-0.5">
            {DATE_CHIPS.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setRange(c.key)}
                className={cn("rounded-[5px] px-2 py-1 text-[11.5px] font-medium transition-colors", range === c.key ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}
              >
                {c.label}
              </button>
            ))}
          </div>
          {activeFilters > 0 && (
            <Button variant="ghost" size="sm" onClick={reset}>
              <X className="size-3.5" /> Clear ({activeFilters})
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <SlidersHorizontal className="size-3.5" /> {filtered.length} of {posts.length} posts
        </span>
        <span>
          Total reach <span className="font-medium tabular text-foreground">{fmtNum(totals.reach)}</span>
        </span>
        <span>
          Saves <span className="font-medium tabular text-foreground">{fmtNum(totals.saves)}</span>
        </span>
        <span>
          Avg ER <span className="font-medium tabular text-foreground">{totals.er.toFixed(2)}%</span>
        </span>
        <span>
          Avg score <span className="font-medium tabular text-foreground">{Math.round(totals.score)}</span>
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No posts match these filters"
          description="Try a different platform, format or search term."
          action={
            <Button variant="outline" size="sm" onClick={reset}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto scrollbar-thin">
            <Table className="min-w-[1080px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[360px]">Content</TableHead>
                  <TableHead>Platform</TableHead>
                  <TableHead>Format</TableHead>
                  <TableHead>Category</TableHead>
                  <SortHead label="Date" active={sortKey === "publishedAt"} dir={sortDir} onClick={() => toggleSort("publishedAt")} />
                  {NUMERIC_COLUMNS.map((c) => (
                    <SortHead key={c.key} label={c.label} active={sortKey === c.key} dir={sortDir} onClick={() => toggleSort(c.key)} align="right" />
                  ))}
                  <SortHead label="Score" active={sortKey === "performanceScore"} dir={sortDir} onClick={() => toggleSort("performanceScore")} align="right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((p, i) => (
                  <motion.tr
                    key={p.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: Math.min(i, 12) * 0.02 }}
                    onClick={() => setSelected(p)}
                    className="cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-accent/50"
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <PostThumb post={p} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-medium">{p.title}</div>
                          <div className="truncate text-[11px] text-muted-foreground">{p.hashtags.slice(0, 3).map((h) => `#${h}`).join(" ")}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <PlatformBadge platform={p.platform} />
                    </TableCell>
                    <TableCell>
                      <FormatBadge format={p.format} />
                    </TableCell>
                    <TableCell>
                      <CategoryBadge category={p.category} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular">{fmtShort(p.publishedAt.slice(0, 10))}</TableCell>
                    {NUMERIC_COLUMNS.map((c) => (
                      <TableCell key={c.key} className="text-right text-xs tabular">
                        {c.render(p)}
                      </TableCell>
                    ))}
                    <TableCell className="text-right">
                      <ScorePill score={p.performanceScore} />
                    </TableCell>
                  </motion.tr>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <PostDetailSheet post={selected} onOpenChange={(open) => !open && setSelected(null)} />
    </div>
  );
}

function SortHead({ label, active, dir, onClick, align = "left" }: { label: string; active: boolean; dir: "asc" | "desc"; onClick: () => void; align?: "left" | "right" }) {
  return (
    <TableHead className={cn(align === "right" && "text-right")}>
      <button type="button" onClick={onClick} className={cn("inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium transition-colors hover:text-foreground", active ? "text-foreground" : "text-muted-foreground")}>
        {label}
        {active ? dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-50" />}
      </button>
    </TableHead>
  );
}
