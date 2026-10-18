import { ArrowUpRight, Bot, Sparkles } from "lucide-react";
import { buildSeries, computeSummary, deriveInsights, fmtNum, topPosts } from "@/lib/analytics/aggregate";
import { getDemoDataset } from "@/lib/demo/seed";
import { getT } from "@/lib/i18n/server";
import { navMessageKeys } from "@/lib/nav-keys";
import { Logo } from "@/components/shared/logo";
import { NAV_ITEMS } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { PreviewChart } from "./preview-chart";
import { Reveal } from "./reveal";

/** Stylised dashboard preview rendered with the real demo dataset. */
export async function DashboardPreview() {
  const { t } = await getT();
  const ds = getDemoDataset();
  const summary = computeSummary(ds.metrics, ds.posts, "90d");
  const series = buildSeries(ds.metrics, "90d").map((p) => ({ label: p.label, reach: p.reach, engagement: p.engagement }));
  const insight = deriveInsights(ds.posts, ds.metrics, ds.trends)[0];
  const best = topPosts(ds.posts, 3);

  const tiles = [
    { label: t("landing.preview.totalReach"), value: fmtNum(summary.totalReach), delta: summary.reachDelta, suffix: "%" },
    { label: t("landing.preview.engagementRate"), value: `${summary.engagementRate}%`, delta: summary.engagementDelta, suffix: " pts" },
    { label: t("landing.preview.followerGrowth"), value: `+${fmtNum(summary.followerGrowth)}`, delta: summary.followerGrowthDelta, suffix: "%" },
    { label: t("landing.preview.contentScore"), value: `${summary.contentScore}`, delta: summary.contentScoreDelta, suffix: " pts" },
  ];

  return (
    <section id="preview" className="scroll-mt-20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{t("landing.preview.eyebrow")}</p>
          <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">{t("landing.preview.title")}</h2>
          <p className="mt-4 text-pretty text-muted-foreground">{t("landing.preview.body")}</p>
        </Reveal>

        <Reveal delay={0.1} className="relative mt-12">
          <div className="pointer-events-none absolute -inset-x-6 -top-8 h-64 rounded-full bg-primary/12 blur-[100px]" aria-hidden />
          <div className="relative overflow-hidden rounded-xl border border-border bg-card shadow-2xl shadow-black/40">
            {/* window chrome */}
            <div className="flex h-10 items-center gap-2 border-b border-border bg-surface px-4">
              <span className="size-2.5 rounded-full bg-foreground/15" />
              <span className="size-2.5 rounded-full bg-foreground/15" />
              <span className="size-2.5 rounded-full bg-foreground/15" />
              <span className="ml-3 truncate font-mono text-[11px] text-muted-foreground">app.sitare.ai/dashboard</span>
            </div>

            <div className="flex">
              {/* sidebar */}
              <aside className="hidden w-48 shrink-0 border-r border-border bg-sidebar p-3 md:block">
                <div className="mb-3 flex items-center gap-2 px-1">
                  <Logo className="size-6" />
                  <span className="text-xs font-semibold">Sitare</span>
                </div>
                <ul className="space-y-0.5">
                  {NAV_ITEMS.slice(0, 9).map((item, i) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.href} className={cn("flex items-center gap-2 rounded-md px-2 py-1.5 text-[11.5px]", i === 0 ? "bg-sidebar-accent text-sidebar-foreground" : "text-muted-foreground")}>
                        <Icon className={cn("size-3.5", i === 0 && "text-primary")} />
                        {t(navMessageKeys(item.key).label)}
                      </li>
                    );
                  })}
                </ul>
              </aside>

              {/* main */}
              <div className="min-w-0 flex-1 p-4 sm:p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold">{t("landing.preview.overview")}</div>
                    <div className="text-[11px] text-muted-foreground">{t("landing.preview.subtitle")}</div>
                  </div>
                  <span className="hidden items-center gap-1.5 rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground sm:inline-flex">
                    <Bot className="size-3.5" />
                    {t("landing.preview.askStrategist")}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {tiles.map((t) => (
                    <div key={t.label} className="rounded-lg border border-border bg-surface p-3">
                      <div className="text-[11px] text-muted-foreground">{t.label}</div>
                      <div className="mt-1 text-xl font-semibold tabular">{t.value}</div>
                      <div className={cn("mt-1 inline-flex items-center gap-0.5 text-[11px] font-medium tabular", t.delta >= 0 ? "text-success" : "text-destructive")}>
                        <ArrowUpRight className={cn("size-3", t.delta < 0 && "rotate-90")} />
                        {t.delta >= 0 ? "+" : ""}
                        {t.delta}
                        {t.suffix}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-3 grid gap-3 lg:grid-cols-[1.6fr_1fr]">
                  <div className="rounded-lg border border-border bg-surface p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-medium">{t("landing.preview.chartTitle")}</span>
                      <span className="text-[11px] text-muted-foreground">{t("landing.preview.weekly")}</span>
                    </div>
                    <div className="h-44 sm:h-52">
                      <PreviewChart data={series} labels={{ reach: t("landing.preview.reach"), engagement: t("landing.preview.engagement") }} />
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <div className="rounded-lg border border-primary/30 bg-primary/8 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
                        <Sparkles className="size-3.5" />
                        {t("landing.preview.insight")}
                      </div>
                      <p className="mt-1.5 text-xs font-medium leading-snug">{insight?.title}</p>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted-foreground">{insight?.body}</p>
                    </div>
                    <div className="flex-1 rounded-lg border border-border bg-surface p-3">
                      <div className="mb-2 text-xs font-medium">{t("landing.preview.bestPosts")}</div>
                      <ul className="space-y-2">
                        {best.map((p) => (
                          <li key={p.id} className="flex items-center gap-2">
                            <span className="flex size-7 shrink-0 items-center justify-center rounded-md text-sm" style={{ background: p.thumbnailColor }} aria-hidden>
                              {p.thumbnailEmoji}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[11.5px]">{p.title}</span>
                            <span className="rounded-sm bg-success/15 px-1.5 py-0.5 text-[10.5px] font-semibold tabular text-success">{p.performanceScore}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
