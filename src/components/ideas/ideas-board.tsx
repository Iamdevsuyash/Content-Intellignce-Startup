"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarPlus, Check, Gauge, Lightbulb, RefreshCw, Search, Sparkles, TrendingUp, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { AIMetaBadge } from "@/components/shared/ai-meta";
import { CategoryBadge, FormatBadge, PlatformBadge, ScorePill, TrendLabelBadge } from "@/components/shared/badges";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { callAI, type AIMeta } from "@/lib/ai/browser";
import type { TrendDiscovery } from "@/lib/ai/schemas";
import { fmtNum } from "@/lib/analytics/aggregate";
import { FEATURES } from "@/lib/features";
import { useT } from "@/lib/i18n/client";
import { CONTENT_FORMATS, type CalendarItem, type ContentCategory, type ContentFormat, type Platform, type TrendLabel } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Formats the generator scripts for filming; the rest it turns into a finished image post. */
const SCRIPT_FORMATS = new Set<ContentFormat>(["reel", "video", "text"]);
/** Formats the generator makes as a finished short video when the server can render one. */
const VIDEO_FORMATS = new Set<ContentFormat>(["reel", "video"]);

export interface IdeaCard {
  id: string;
  title: string;
  /** The same idea in Hinglish, when the trend matcher wrote one (customers speak Hindi, or flag `hinglishIdeas`). */
  titleHinglish?: string;
  trendId: string;
  trendName: string;
  trendNameHinglish?: string;
  trendLabel: TrendLabel;
  format: ContentFormat;
  platform: Platform;
  category: ContentCategory;
  score: number;
  expectedReach: number;
  why: string;
  /** What the account's own posts say about this kind of content, when they say something. */
  learned?: string;
  opportunityScore: number;
  growthRate: number;
  source: "trend" | "ai";
  hook?: string;
  /** The idea comes from a trend the background fetcher found (not the seeded set). */
  live?: boolean;
}

interface TrendSummary {
  id: string;
  name: string;
  label: TrendLabel;
  opportunityScore: number;
  platforms: Platform[];
}

function tomorrow() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function addToCalendar(idea: IdeaCard, fallbackError: string) {
  const item: CalendarItem = {
    id: `cal_${Date.now()}`,
    workspaceId: "ws_smilecare",
    title: idea.title,
    date: tomorrow(),
    time: "19:00",
    platform: "instagram",
    format: idea.format,
    category: idea.source === "trend" ? "trend" : idea.category === "promotional" ? "educational" : idea.category,
    status: "idea",
    predictedScore: idea.score,
    source: idea.source,
  };
  const res = await fetch("/api/calendar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(item) });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? fallbackError);
  }
}

export function IdeasBoard({
  ideas,
  trends,
  videoAvailable = false,
  seasonal,
  starters = null,
  defaultIdeaLanguage = "en",
}: {
  ideas: IdeaCard[];
  trends: TrendSummary[];
  videoAvailable?: boolean;
  /** "hinglish" for a business whose customers speak Hindi; the switch can still show English. */
  defaultIdeaLanguage?: "en" | "hinglish";
  seasonal?: { title: string; topics: string[] };
  /** Topics to start with while the business has no live trends yet. */
  starters?: { place: string; topics: string[] } | null;
}) {
  const t = useT();
  const [search, setSearch] = useState("");
  const [format, setFormat] = useState<ContentFormat | "all">("all");
  const [ideaLanguage, setIdeaLanguage] = useState<"en" | "hinglish">(defaultIdeaLanguage);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [discovery, setDiscovery] = useState<TrendDiscovery | null>(null);
  const [meta, setMeta] = useState<AIMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await callAI<TrendDiscovery>("/api/ai/trends", {});
      setDiscovery(res.data);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("ideas.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const aiIdeas = useMemo<IdeaCard[]>(() => {
    if (!discovery) return [];
    return discovery.recommendations.flatMap((rec) => {
      const trend = trends.find((x) => x.id === rec.trendId);
      if (!trend) return [];
      return rec.ideas.map((idea, i) => ({
        id: `ai_${rec.trendId}_${i}`,
        title: idea.title,
        hook: idea.hook,
        trendId: trend.id,
        trendName: trend.name,
        trendLabel: trend.label,
        format: idea.format as ContentFormat,
        platform: trend.platforms[0] ?? "instagram",
        category: "trend" as ContentCategory,
        score: trend.opportunityScore,
        expectedReach: 0,
        why: idea.whyNow,
        opportunityScore: trend.opportunityScore,
        growthRate: 0,
        source: "ai" as const,
      }));
    });
  }, [discovery, trends]);

  const matches = (idea: IdeaCard) => {
    const q = search.trim().toLowerCase();
    if (format !== "all" && idea.format !== format) return false;
    if (q && !idea.title.toLowerCase().includes(q) && !idea.trendName.toLowerCase().includes(q) && !(idea.hook ?? "").toLowerCase().includes(q)) return false;
    return true;
  };

  // In Hinglish the card, the search and the topic sent to the generator all use the Hinglish wording.
  const hasHinglish = ideas.some((i) => i.titleHinglish);
  const shownIdeas = ideaLanguage === "hinglish" ? ideas.map((i) => (i.titleHinglish ? { ...i, title: i.titleHinglish, trendName: i.trendNameHinglish ?? i.trendName } : i)) : ideas;
  const filteredIdeas = shownIdeas.filter(matches);
  const filteredAI = aiIdeas.filter(matches);
  const grouped = useMemo(() => {
    const map = new Map<string, IdeaCard[]>();
    filteredAI.forEach((i) => map.set(i.trendId, [...(map.get(i.trendId) ?? []), i]));
    return [...map.entries()];
  }, [filteredAI]);

  const onAdd = async (idea: IdeaCard) => {
    try {
      await addToCalendar(idea, t("ideas.couldNotAdd"));
      setAdded((s) => new Set(s).add(idea.id));
      toast.success(t("ideas.addedToast"), { description: t("ideas.addedDescription", { title: idea.title }) });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("ideas.couldNotAdd"));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("nav.ideas")}
        description={t("ideas.description")}
        actions={
          <Button asChild size="sm">
            <Link href="/generator">
              <Wand2 className="size-3.5" /> {t("generator.title")}
            </Link>
          </Button>
        }
      />

      {seasonal && seasonal.topics.length > 0 && (
        <section className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
          <h3 className="text-sm font-semibold">{seasonal.title}</h3>
          <div className="flex flex-wrap gap-2">
            {seasonal.topics.map((topic) => (
              <Link key={topic} href={`/generator?topic=${encodeURIComponent(topic)}`} className="rounded-full border border-primary/30 bg-background px-3 py-1.5 text-xs font-medium transition-colors hover:border-primary hover:text-primary">
                {topic}
              </Link>
            ))}
          </div>
        </section>
      )}

      {starters && ideas.length === 0 ? (
        <section className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2">
            <Lightbulb className="size-4 text-chart-5" />
            <h3 className="text-sm font-semibold">{t("ideas.startersTitle")}</h3>
          </div>
          <p className="text-sm text-muted-foreground">{t("ideas.startersNote", { place: starters.place })}</p>
          {starters.topics.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {starters.topics.map((topic) => (
                <Link key={topic} href={`/generator?topic=${encodeURIComponent(topic)}`} className="rounded-full border border-border bg-background px-3 py-1.5 text-sm transition-colors hover:border-primary hover:text-primary">
                  {topic}
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("ideas.searchPlaceholder")} className="pl-8" />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Chip active={format === "all"} onClick={() => setFormat("all")}>
                {t("ideas.allFormats")}
              </Chip>
              {CONTENT_FORMATS.filter((f) => f !== "text" && f !== "story").map((f) => (
                <Chip key={f} active={format === f} onClick={() => setFormat(f)}>
                  {t(`ideas.formats.${f}`)}
                </Chip>
              ))}
            </div>
            {hasHinglish && (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("ideas.ideaLanguage")}>
                <span className="text-xs text-muted-foreground">{t("ideas.ideaLanguage")}</span>
                <Chip active={ideaLanguage === "en"} onClick={() => setIdeaLanguage("en")}>
                  {t("ideas.ideaLanguageEnglish")}
                </Chip>
                <Chip active={ideaLanguage === "hinglish"} onClick={() => setIdeaLanguage("hinglish")}>
                  {t("ideas.ideaLanguageHinglish")}
                </Chip>
              </div>
            )}
          </div>
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Lightbulb className="size-4 text-chart-5" />
              <h3 className="text-sm font-semibold">{t("ideas.trendTitle")}</h3>
              <span className="text-xs text-muted-foreground">{t("ideas.trendCount", { n: filteredIdeas.length })}</span>
            </div>
            {filteredIdeas.length === 0 ? (
              <EmptyState icon={Search} title={t("ideas.noMatchTitle")} description={t("ideas.noMatchBody")} />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <AnimatePresence>
                  {filteredIdeas.map((idea, i) => (
                    <IdeaCardView key={idea.id} idea={idea} index={i} added={added.has(idea.id)} videoAvailable={videoAvailable} onAdd={() => onAdd(idea)} />
                  ))}
                </AnimatePresence>
              </div>
            )}
          </section>
        </>
      )}

      {trends.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              <h3 className="text-sm font-semibold">{t("ideas.aiTitle")}</h3>
              <AIMetaBadge meta={meta} />
            </div>
            {discovery && (
              <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
                <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> {t("ideas.regenerate")}
              </Button>
            )}
          </div>
          {discovery?.headline && !loading && <p className="text-xs text-muted-foreground">{discovery.headline}</p>}
          {!discovery && !loading && !error ? (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-border p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">{t("ideas.aiOffer")}</p>
              <Button variant="outline" size="sm" onClick={load}>
                <Sparkles className="size-3.5" /> {t("ideas.aiLoad")}
              </Button>
            </div>
          ) : loading ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-52 rounded-xl" />
              ))}
            </div>
          ) : error ? (
            <EmptyState
              icon={Sparkles}
              title={t("ideas.loadFailedTitle")}
              description={error}
              action={
                <Button variant="outline" size="sm" onClick={load}>
                  {t("ideas.retry")}
                </Button>
              }
            />
          ) : grouped.length === 0 ? (
            <EmptyState icon={Search} title={t("ideas.noAiTitle")} description={t("ideas.noAiBody")} />
          ) : (
            <div className="space-y-5">
              {grouped.map(([trendId, list]) => {
                const trend = trends.find((x) => x.id === trendId);
                return (
                  <div key={trendId}>
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                      <TrendingUp className="size-3.5 text-muted-foreground" />
                      <TrendLink trendId={trendId} className="font-medium hover:underline">
                        {trend?.name}
                      </TrendLink>
                      {trend && <TrendLabelBadge label={trend.label} text={t(`ideas.trendLabels.${trend.label}`)} />}
                      {trend && <span className="text-muted-foreground">{t("ideas.opportunity", { n: trend.opportunityScore })}</span>}
                    </div>
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                      <AnimatePresence>
                        {list.map((idea, i) => (
                          <IdeaCardView key={idea.id} idea={idea} index={i} added={added.has(idea.id)} videoAvailable={videoAvailable} onAdd={() => onAdd(idea)} />
                        ))}
                      </AnimatePresence>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("rounded-full border px-2.5 py-1 text-xs font-medium transition-colors", active ? "border-primary/40 bg-primary/15 text-primary" : "border-border bg-surface text-muted-foreground hover:text-foreground")}
    >
      {children}
    </button>
  );
}

/** Links to the trend page when that module is enabled; plain text otherwise. */
function TrendLink({ trendId, className, children }: { trendId: string; className: string; children: React.ReactNode }) {
  if (!FEATURES.trends) return <span className={className}>{children}</span>;
  return (
    <Link href={`/trends?trend=${trendId}`} className={className}>
      {children}
    </Link>
  );
}

function IdeaCardView({ idea, index, added, videoAvailable, onAdd }: { idea: IdeaCard; index: number; added: boolean; videoAvailable: boolean; onAdd: () => void }) {
  const t = useT();
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ delay: Math.min(index, 8) * 0.04 }}>
      <Card className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold leading-snug">{idea.title}</div>
            {idea.hook && <p className="mt-1 text-xs italic text-muted-foreground">“{idea.hook}”</p>}
          </div>
          <ScorePill score={idea.score} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <PlatformBadge platform={idea.platform} />
          <FormatBadge format={idea.format} label={t(`ideas.formats.${idea.format}`)} />
          <CategoryBadge category={idea.category} label={t(`ideas.categories.${idea.category}`)} />
          {idea.source === "ai" && <span className="rounded-sm bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">{t("ideas.badgeAi")}</span>}
          {idea.live && <span className="rounded-sm bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">{t("ideas.badgeLive")}</span>}
        </div>
        <p className="line-clamp-3 flex-1 text-xs leading-relaxed text-muted-foreground">{idea.why || t("ideas.alignedWith", { trend: idea.trendName })}</p>
        {idea.learned && <p className="text-[11px] font-medium leading-relaxed text-primary">{idea.learned}</p>}
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <TrendLink trendId={idea.trendId} className="inline-flex min-w-0 items-center gap-1 hover:text-foreground">
            <TrendingUp className="size-3 shrink-0" />
            <span className="truncate">{idea.trendName}</span>
          </TrendLink>
          {idea.expectedReach > 0 && <span className="tabular">{t("ideas.reach", { n: fmtNum(idea.expectedReach) })}</span>}
        </div>
        <div className="flex flex-wrap gap-1.5 border-t border-border pt-3">
          <Button asChild size="xs" variant="secondary">
            <Link href={`/generator?topic=${encodeURIComponent(idea.title)}&contentType=${idea.format}&trend=${encodeURIComponent(idea.trendId)}`}>
              <Wand2 className="size-3" /> {videoAvailable && VIDEO_FORMATS.has(idea.format) ? t("ideas.makeVideo") : SCRIPT_FORMATS.has(idea.format) ? t("ideas.scriptIt") : t("ideas.makePost")}
            </Link>
          </Button>
          {FEATURES.predict && (
            <Button asChild size="xs" variant="ghost">
              <Link href={`/predict?idea=${encodeURIComponent(idea.title)}&format=${idea.format}`}>
                <Gauge className="size-3" /> {t("ideas.predict")}
              </Link>
            </Button>
          )}
          {FEATURES.calendar && (
            <Button size="xs" variant={added ? "outline" : "ghost"} className="ml-auto" onClick={onAdd} disabled={added}>
              {added ? <Check className="size-3 text-success" /> : <CalendarPlus className="size-3" />}
              {added ? t("ideas.added") : t("ideas.addToCalendar")}
            </Button>
          )}
        </div>
      </Card>
    </motion.div>
  );
}
