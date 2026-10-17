import "server-only";
import { accountSignals, byCategory, byFormat, byHour, computeSummary, topPosts } from "@/lib/analytics/aggregate";
import { calibrationFor } from "@/lib/analytics/calibrate";
import { describeCalibration, type Calibration } from "@/lib/scoring/calibration";
import { DEMO_WORKSPACE_ID, getRepository } from "@/lib/data";
import { INDUSTRIES, type CalendarItem, type Competitor, type DailyMetric, type Post, type Trend, type Workspace } from "@/lib/types";

/** Everything an AI service needs to reason about a workspace. Loaded once per request. */
export interface WorkspaceContext {
  workspace: Workspace;
  posts: Post[];
  metrics: DailyMetric[];
  trends: Trend[];
  competitors: Competitor[];
  calendar: CalendarItem[];
  signals: ReturnType<typeof accountSignals>;
  /** The predictor's correction from past predictions vs. outcomes; absent or unapplied until there is enough history. */
  calibration?: Calibration;
}

export async function loadWorkspaceContext(workspaceId = DEMO_WORKSPACE_ID): Promise<WorkspaceContext> {
  const repo = await getRepository();
  const [workspace, posts, metrics, trends, competitors, calendar] = await Promise.all([
    repo.getWorkspace(workspaceId),
    repo.listPosts(workspaceId),
    repo.listMetrics(workspaceId),
    repo.listTrends(workspaceId),
    repo.listCompetitors(workspaceId),
    repo.listCalendar(workspaceId),
  ]);
  if (!workspace) throw new Error(`Workspace ${workspaceId} not found`);
  const calibration = await calibrationFor(workspaceId, posts);
  return { workspace, posts, metrics, trends, competitors, calendar, signals: accountSignals(posts), calibration };
}

/** Compact, token-efficient summary of the account for LLM prompts. */
export function summarizeContext(ctx: WorkspaceContext): string {
  const s = computeSummary(ctx.metrics, ctx.posts, "30d");
  const cats = byCategory(ctx.posts).slice(0, 6);
  const formats = byFormat(ctx.posts);
  const hours = byHour(ctx.posts)
    .filter((h) => h.posts > 0)
    .sort((a, b) => b.avgEngagementRate - a.avgEngagementRate)
    .slice(0, 3);
  const top = topPosts(ctx.posts, 5);
  // With enough history the model should also know what did not work, so it stops recommending it.
  const worst = ctx.posts.length >= 8 ? [...ctx.posts].sort((a, b) => a.performanceScore - b.performanceScore).slice(0, 3) : [];
  const trends = [...ctx.trends].sort((a, b) => b.opportunityScore - a.opportunityScore).slice(0, 6);

  return [
    summarizeBusiness(ctx.workspace),
    `FOLLOWERS: ${s.followers}. LAST 30 DAYS: reach ${s.totalReach} (${s.reachDelta >= 0 ? "+" : ""}${s.reachDelta}%), engagement rate ${s.engagementRate}%, follower growth ${s.followerGrowth}, avg content score ${s.contentScore}/100, ${s.postsThisPeriod} posts.`,
    `CATEGORY PERFORMANCE (avg reach / ER / score): ${cats.map((c) => `${c.label}: ${c.avgReach}/${c.avgEngagementRate}%/${c.avgScore} (${c.posts} posts)`).join("; ")}`,
    `FORMAT PERFORMANCE: ${formats.map((f) => `${f.label}: ${f.avgReach} reach, ${f.avgEngagementRate}% ER (${f.posts})`).join("; ")}`,
    `BEST POSTING HOURS: ${hours.map((h) => `${h.label} (${h.avgEngagementRate}% ER)`).join(", ")}`,
    `TOP POSTS: ${top.map((p) => `"${p.title}" [${p.platform}/${p.format}/${p.category}] reach ${p.reach}, saves ${p.saves}, score ${p.performanceScore}`).join("; ")}`,
    worst.length ? `WEAKEST POSTS (avoid repeating): ${worst.map((p) => `"${p.title}" [${p.platform}/${p.format}/${p.category}] reach ${p.reach}, score ${p.performanceScore}`).join("; ")}` : "",
    ctx.calibration?.applied ? `PREDICTOR CALIBRATION: ${describeCalibration(ctx.calibration)}` : "",
    `TRENDS (opportunity/growth/competition): ${trends.map((t) => `${t.name} [${t.label}] ${t.opportunityScore}/${t.growthRate}%/${t.competition}`).join("; ")}`,
    `COMPETITORS: ${ctx.competitors.map((c) => `${c.name} ${c.followers} followers, ${c.postsPerWeek}/wk, ${c.avgEngagementRate}% ER, topics: ${c.topTopics.join(", ")}`).join("; ")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Business identity and brand voice only — for generation prompts that don't need analytics. */
export function summarizeBusiness(w: Workspace): string {
  return [`BRAND: ${w.name}${w.handle ? ` (${w.handle})` : ""} — ${w.industry}, ${w.location}. ${w.description}`, summarizeBrand(w.brand, w.details)].join("\n");
}

function summarizeBrand(b: Workspace["brand"], d?: Workspace["details"]): string {
  return [
    d?.specialties.length ? `SPECIALTIES: ${d.specialties.join(", ")}.` : "",
    d?.team.some((t) => t.showOnPosts) ? `PRACTITIONERS: ${d.team.filter((t) => t.showOnPosts).map((t) => [t.name, t.qualification && `(${t.qualification})`].filter(Boolean).join(" ")).join("; ")}.` : "",
    d?.customerLanguages.length ? `CUSTOMERS SPEAK: ${d.customerLanguages.join(", ")}.` : "",
    b.services.length ? `SERVICES: ${b.services.join(", ")}.` : "",
    b.targetAudience ? `AUDIENCE: ${b.targetAudience}.` : "",
    b.usp ? `USP: ${b.usp}.` : "",
    b.goals.length ? `GOALS: ${b.goals.join(", ")}.` : "",
    `VOICE: ${b.tone} tone, written in ${b.language}.`,
    b.guidelines ? `BRAND GUIDELINES: ${b.guidelines}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** System prompt for every AI task. The business's industry and location come from its workspace, not from this file. */
export function systemPersona(w: Pick<Workspace, "industry" | "location">): string {
  const industry = INDUSTRIES.find((i) => i.value === w.industry)?.label ?? w.industry;
  const where = w.location.trim() ? `, based in ${w.location.trim()}` : "";
  return `You are Sitare AI Strategist, a senior social media strategist for small and local businesses. The business you are working for is in the ${industry} industry${where}. You are data-driven, specific, and practical. You reference the account's real numbers when relevant, prefer educational and trend-aligned formats, and always give concrete next actions. Never invent metrics not in the context. Keep language crisp and free of fluff.`;
}
