import "server-only";
import { getRepository } from "@/lib/data";
import type { TrendSignal } from "@/lib/types";
import { LIVE_TREND_TTL_HOURS, selectCandidates } from "./match";
import { scoreSignal } from "./score";

const HOUR = 3_600_000;
const SAMPLES_PER_SOURCE = 5;

export interface SourceDiagnostics {
  source: string;
  total: number;
  byKind: Record<string, number>;
  newestSeenAt: string;
  samples: Array<{ title: string; kind: string; region: string; topic?: string | null; traffic: number; seenCount: number; headline?: string }>;
}

export interface WorkspaceDiagnostics {
  workspaceId: string;
  name: string;
  industry: string;
  /** What the matcher would send to the model right now (before the LLM call). */
  candidates: Array<{ source: string; kind: string; title: string; trendScore: number }>;
  /** What the last match run kept, traced back to the signal it came from. */
  live: Array<{ name: string; relevance: number; opportunity: number; from?: { source: string; title: string; kind: string }; ideas: string[] }>;
}

export interface TrendDiagnostics {
  generatedAt: string;
  sources: SourceDiagnostics[];
  workspaces: WorkspaceDiagnostics[];
}

/**
 * Read-only view for judging trend quality: what each source has stored, what the matcher would
 * offer each workspace, and which signals the live trends actually came from. Makes no model call.
 */
export async function trendDiagnostics(opts: { now?: Date; workspaceId?: string } = {}): Promise<TrendDiagnostics> {
  const now = opts.now ?? new Date();
  const repo = await getRepository();
  const signals = await repo.listTrendSignals({ seenSince: new Date(now.getTime() - LIVE_TREND_TTL_HOURS * HOUR) });
  const upcoming = (await repo.listTrendSignals({ source: "calendar" })).filter((s) => s.eventDate && Date.parse(s.eventDate) >= now.getTime() - 24 * HOUR);
  const pool = [...signals.filter((s) => s.source !== "calendar"), ...upcoming];
  const byId = new Map(pool.map((s) => [s.id, s]));

  const all = await repo.listAllWorkspaces();
  const workspaces: WorkspaceDiagnostics[] = [];
  for (const w of opts.workspaceId ? all.filter((x) => x.id === opts.workspaceId) : all) {
    const live = (await repo.listTrends(w.id)).filter((t) => t.origin === "live");
    workspaces.push({
      workspaceId: w.id,
      name: w.name,
      industry: w.industry,
      candidates: selectCandidates(w, pool, now).map(({ signal, score }) => ({ source: signal.source, kind: signal.kind, title: signal.title, trendScore: score.trendScore })),
      live: live.map((t) => {
        const s = t.signalId ? byId.get(t.signalId) : undefined;
        return { name: t.name, relevance: t.industryRelevance, opportunity: t.opportunityScore, from: s && { source: s.source, title: s.title, kind: s.kind }, ideas: t.contentIdeas };
      }),
    });
  }
  return { generatedAt: now.toISOString(), sources: summariseSources(pool, now), workspaces };
}

function summariseSources(pool: TrendSignal[], now: Date): SourceDiagnostics[] {
  const groups = new Map<string, TrendSignal[]>();
  for (const s of pool) groups.set(s.source, [...(groups.get(s.source) ?? []), s]);
  return [...groups.entries()]
    .map(([source, list]) => {
      const newest = [...list].sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
      const byKind: Record<string, number> = {};
      for (const s of list) byKind[s.kind] = (byKind[s.kind] ?? 0) + 1;
      return {
        source,
        total: list.length,
        byKind,
        newestSeenAt: newest[0].lastSeenAt,
        samples: [...list]
          .sort((a, b) => scoreSignal(b, now).trendScore - scoreSignal(a, now).trendScore)
          .slice(0, SAMPLES_PER_SOURCE)
          .map((s) => ({ title: s.title, kind: s.kind, region: s.region, topic: s.topic, traffic: s.traffic, seenCount: s.seenCount, headline: s.newsItems[0]?.title })),
      };
    })
    .sort((a, b) => a.source.localeCompare(b.source));
}
