"use client";

import { useMemo } from "react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "@/components/charts/chart-tooltip";
import { CategoryBadge, FormatBadge, PlatformBadge } from "@/components/shared/badges";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtNum, fmtShort } from "@/lib/analytics/aggregate";
import { CATEGORY_META, type Competitor, type ContentCategory } from "@/lib/types";
import type { YouStats } from "./competitors-view";

interface Props {
  competitor: Competitor | null;
  you: YouStats;
  onOpenChange: (open: boolean) => void;
}

export function CompetitorSheet({ competitor: c, you, onOpenChange }: Props) {
  const best = useMemo(() => (c ? [...c.recentPosts].sort((a, b) => b.engagementRate - a.engagementRate) : []), [c]);
  const growth = useMemo(() => (c ? c.followerHistory.map((v, i) => ({ week: `W${i - c.followerHistory.length + 1}`, followers: v })) : []), [c]);
  const cats = useMemo(() => (c ? (Object.entries(c.categoryMix) as [ContentCategory, number][]).sort((a, b) => b[1] - a[1]) : []), [c]);
  const sixMonthGrowth = c && c.followerHistory.length > 1 ? Math.round(((c.followers - c.followerHistory[0]) / Math.max(c.followerHistory[0], 1)) * 100) : 0;
  const weeklyGain = c && c.followerHistory.length > 1 ? Math.round((c.followers - c.followerHistory[0]) / (c.followerHistory.length - 1)) : 0;

  return (
    <Sheet open={Boolean(c)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl scrollbar-thin">
        {c && (
          <>
            <SheetHeader>
              <div className="flex items-center gap-2">
                <span className="size-2.5 rounded-full" style={{ background: c.color }} />
                <SheetTitle>{c.name}</SheetTitle>
                <PlatformBadge platform={c.platform} />
              </div>
              <SheetDescription>
                {c.handle} · {c.location} · tracked since {fmtShort(c.addedAt)}
              </SheetDescription>
            </SheetHeader>

            <div className="space-y-6 px-4 pb-6">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: "Followers", value: fmtNum(c.followers), sub: `you: ${fmtNum(you.followers)}` },
                  { label: "Posts / week", value: `${c.postsPerWeek}`, sub: `you: ${you.postsPerWeek}` },
                  { label: "Avg ER", value: `${c.avgEngagementRate}%`, sub: `you: ${you.avgEngagementRate}%` },
                  { label: "Avg reach", value: fmtNum(c.avgReach), sub: `you: ${fmtNum(you.avgReach)}` },
                ].map((s) => (
                  <div key={s.label} className="rounded-md bg-surface p-3">
                    <div className="text-[10.5px] uppercase tracking-wide text-muted-foreground">{s.label}</div>
                    <div className="text-lg font-semibold tabular">{s.value}</div>
                    <div className="text-[10.5px] text-muted-foreground">{s.sub}</div>
                  </div>
                ))}
              </div>

              <section>
                <h4 className="mb-1 text-sm font-semibold">Growth pattern</h4>
                <p className="mb-2 text-xs text-muted-foreground">
                  {sixMonthGrowth >= 0 ? "+" : ""}{sixMonthGrowth}% over 26 weeks · ~{fmtNum(weeklyGain)} new followers / week · {c.postsPerWeek >= 5 ? "high-volume" : c.postsPerWeek >= 3 ? "steady" : "low-frequency"} posting
                </p>
                <div className="h-36">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={growth} margin={{ top: 4, right: 4, bottom: 0, left: -10 }}>
                      <defs>
                        <linearGradient id={`grad-${c.id}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={c.color} stopOpacity={0.35} />
                          <stop offset="100%" stopColor={c.color} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="week" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} interval={5} />
                      <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} tickFormatter={(v) => fmtNum(v)} width={44} />
                      <Tooltip content={<ChartTooltip />} />
                      <Area type="monotone" dataKey="followers" name="Followers" stroke={c.color} strokeWidth={2} fill={`url(#grad-${c.id})`} isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section>
                <h4 className="mb-2 text-sm font-semibold">Category mix</h4>
                <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
                  {cats.map(([k, v], i) => (
                    <div key={k} title={`${CATEGORY_META[k].label} ${v}%`} style={{ width: `${v}%`, background: c.color, opacity: 1 - i * 0.14 }} />
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                  {cats.map(([k, v]) => (
                    <span key={k} className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <CategoryBadge category={k} />
                      <span className="tabular">{v}%</span>
                    </span>
                  ))}
                </div>
              </section>

              <section>
                <h4 className="mb-2 text-sm font-semibold">Best performing content</h4>
                <div className="overflow-x-auto rounded-md border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Post</TableHead>
                        <TableHead className="text-right">Reach</TableHead>
                        <TableHead className="text-right">Likes</TableHead>
                        <TableHead className="text-right">ER</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {best.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell>
                            <div className="max-w-[240px] truncate text-xs font-medium">{p.title}</div>
                            <div className="mt-1 flex items-center gap-1.5">
                              <FormatBadge format={p.format} className="text-[10px]" />
                              <CategoryBadge category={p.category} />
                              <span className="text-[10.5px] text-muted-foreground">{fmtShort(p.publishedAt)}</span>
                            </div>
                          </TableCell>
                          <TableCell className="text-right text-xs tabular">{fmtNum(p.reach)}</TableCell>
                          <TableCell className="text-right text-xs tabular">{fmtNum(p.likes)}</TableCell>
                          <TableCell className="text-right text-xs font-semibold tabular">{p.engagementRate}%</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
