/**
 * Persistence for what the pipeline learns from: signal observations (per-source baselines),
 * the ranked clusters each workspace saw, the feedback events on them, the link from a generated
 * post back to its trend, and per-source reliability. Same backend choice as `store.ts`.
 *
 * Privacy: nothing here stores authors, usernames or handles. Observations carry only the public
 * trend text (scrubbed of @mentions), numbers and ids.
 */
import "server-only";
import { prismaOf, getTrendStore } from "./store";

export const FEEDBACK_EVENTS = ["shown", "dismissed", "accepted", "generated", "approved", "published"] as const;
export type FeedbackEvent = (typeof FEEDBACK_EVENTS)[number];

export interface ObservationRow {
  source: string;
  geoKey: string;
  signalId: string;
  kind: string;
  title: string;
  rawVolume?: number;
  sourceRank?: number;
  intensity?: number;
  observedAt: string;
}

export interface ClusterRow {
  workspaceId: string;
  scanId: string;
  clusterKey: string;
  trendId: string;
  title: string;
  kind: string;
  score: number;
  momentum: number;
  geoLevel?: string;
  sources: string[];
  safetyLabel?: string;
  safe: boolean;
  createdAt: string;
}

export interface FeedbackRow {
  workspaceId: string;
  scanId: string;
  clusterKey: string;
  trendId: string;
  event: FeedbackEvent;
  position?: number;
  /** `{ source: rrfShare }`, shares sum to 1. */
  contributingSources: Record<string, number>;
  generationId?: string;
  userId?: string;
  createdAt: string;
}

export interface PostLinkRow {
  workspaceId: string;
  generationId: string;
  scanId: string;
  clusterKey: string;
  trendId: string;
  contributingSources: Record<string, number>;
  postId?: string;
  publishedAt?: string;
  engagementRatio?: number;
  createdAt: string;
}

export interface ReliabilityRow {
  weightsVersion: string;
  source: string;
  scope: string;
  geoKey: string;
  okRateEwma?: number;
  healthScore?: number;
  agreementRbo?: number;
  corroborationRate?: number;
  leadLagHours?: number;
  uniqueContribution?: number;
  alpha: number;
  beta: number;
  n: number;
  priorWeight: number;
  weight: number;
  computedAt: string;
}

export interface LearningStore {
  addObservations(rows: ObservationRow[]): Promise<void>;
  listObservations(q: { source?: string; geoKeys?: string[]; sinceMs: number }): Promise<ObservationRow[]>;
  addClusters(rows: ClusterRow[]): Promise<void>;
  listClusters(workspaceId: string, sinceMs: number): Promise<ClusterRow[]>;
  /** Across all workspaces (nightly weights job). */
  listAllClusters(sinceMs: number): Promise<ClusterRow[]>;
  addFeedback(rows: FeedbackRow[]): Promise<void>;
  listFeedback(q: { workspaceId?: string; sinceMs?: number; events?: FeedbackEvent[] }): Promise<FeedbackRow[]>;
  putPostLink(row: PostLinkRow): Promise<void>;
  getPostLinkByGeneration(workspaceId: string, generationId: string): Promise<PostLinkRow | null>;
  updatePostLink(workspaceId: string, generationId: string, patch: Partial<Pick<PostLinkRow, "postId" | "publishedAt" | "engagementRatio">>): Promise<void>;
  listPostLinks(sinceMs: number): Promise<PostLinkRow[]>;
  putReliability(rows: ReliabilityRow[]): Promise<void>;
  /** Rows of one weights version (default: the latest). */
  listReliability(weightsVersion?: string): Promise<ReliabilityRow[]>;
  /** Rows of every version computed since `sinceMs` (weight history). */
  listReliabilityHistory(sinceMs: number): Promise<ReliabilityRow[]>;
}

const t = (iso: string) => Date.parse(iso);

/* ---------------------------------- memory ---------------------------------- */

interface Mem {
  observations: ObservationRow[];
  clusters: ClusterRow[];
  feedback: FeedbackRow[];
  links: Map<string, PostLinkRow>;
  reliability: ReliabilityRow[];
}
const g = globalThis as unknown as { __sitareLearningMem?: Mem };
const mem = (): Mem => (g.__sitareLearningMem ??= { observations: [], clusters: [], feedback: [], links: new Map(), reliability: [] });

const MAX_MEM_OBSERVATIONS = 20_000;

class MemoryLearningStore implements LearningStore {
  async addObservations(rows: ObservationRow[]) {
    const m = mem();
    m.observations.push(...rows);
    if (m.observations.length > MAX_MEM_OBSERVATIONS) m.observations.splice(0, m.observations.length - MAX_MEM_OBSERVATIONS);
  }
  async listObservations(q: { source?: string; geoKeys?: string[]; sinceMs: number }) {
    return mem().observations.filter((o) => t(o.observedAt) >= q.sinceMs && (!q.source || o.source === q.source) && (!q.geoKeys || q.geoKeys.includes(o.geoKey)));
  }
  async addClusters(rows: ClusterRow[]) {
    mem().clusters.push(...rows);
  }
  async listClusters(workspaceId: string, sinceMs: number) {
    return mem().clusters.filter((c) => c.workspaceId === workspaceId && t(c.createdAt) >= sinceMs);
  }
  async listAllClusters(sinceMs: number) {
    return mem().clusters.filter((c) => t(c.createdAt) >= sinceMs);
  }
  async addFeedback(rows: FeedbackRow[]) {
    mem().feedback.push(...rows);
  }
  async listFeedback(q: { workspaceId?: string; sinceMs?: number; events?: FeedbackEvent[] }) {
    return mem().feedback.filter((f) => (!q.workspaceId || f.workspaceId === q.workspaceId) && (!q.sinceMs || t(f.createdAt) >= q.sinceMs) && (!q.events || q.events.includes(f.event)));
  }
  async putPostLink(row: PostLinkRow) {
    mem().links.set(`${row.workspaceId}|${row.generationId}`, row);
  }
  async getPostLinkByGeneration(workspaceId: string, generationId: string) {
    return mem().links.get(`${workspaceId}|${generationId}`) ?? null;
  }
  async updatePostLink(workspaceId: string, generationId: string, patch: Partial<Pick<PostLinkRow, "postId" | "publishedAt" | "engagementRatio">>) {
    const k = `${workspaceId}|${generationId}`;
    const prev = mem().links.get(k);
    if (prev) mem().links.set(k, { ...prev, ...patch });
  }
  async listPostLinks(sinceMs: number) {
    return [...mem().links.values()].filter((l) => t(l.createdAt) >= sinceMs);
  }
  async putReliability(rows: ReliabilityRow[]) {
    const m = mem();
    for (const r of rows) {
      const i = m.reliability.findIndex((x) => x.weightsVersion === r.weightsVersion && x.source === r.source && x.scope === r.scope && x.geoKey === r.geoKey);
      if (i >= 0) m.reliability[i] = r;
      else m.reliability.push(r);
    }
  }
  async listReliabilityHistory(sinceMs: number) {
    return mem().reliability.filter((r) => t(r.computedAt) >= sinceMs);
  }
  async listReliability(weightsVersion?: string) {
    const all = mem().reliability;
    const v = weightsVersion ?? all.reduce<string | undefined>((best, r) => (!best || r.computedAt > (all.find((x) => x.weightsVersion === best)?.computedAt ?? "") ? r.weightsVersion : best), undefined);
    return v ? all.filter((r) => r.weightsVersion === v) : [];
  }
}

/* ---------------------------------- postgres ---------------------------------- */

type Db = NonNullable<ReturnType<typeof prismaOf>>;
const num = (v: number | null | undefined) => v ?? undefined;
const shares = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, number>) : {});

class PrismaLearningStore implements LearningStore {
  constructor(private readonly db: Db) {}

  async addObservations(rows: ObservationRow[]) {
    if (!rows.length) return;
    await this.db.sourceObservation.createMany({ data: rows.map((r) => ({ ...r, observedAt: new Date(r.observedAt) })) });
  }
  async listObservations(q: { source?: string; geoKeys?: string[]; sinceMs: number }) {
    const rows = await this.db.sourceObservation.findMany({
      where: { observedAt: { gte: new Date(q.sinceMs) }, ...(q.source ? { source: q.source } : {}), ...(q.geoKeys ? { geoKey: { in: q.geoKeys } } : {}) },
      take: 50_000,
    });
    return rows.map((r) => ({ source: r.source, geoKey: r.geoKey, signalId: r.signalId, kind: r.kind, title: r.title, rawVolume: num(r.rawVolume), sourceRank: num(r.sourceRank), intensity: num(r.intensity), observedAt: r.observedAt.toISOString() }));
  }
  async addClusters(rows: ClusterRow[]) {
    if (!rows.length) return;
    await this.db.trendCluster.createMany({ data: rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt) })) });
  }
  async listClusters(workspaceId: string, sinceMs: number) {
    return this.clusterRows(await this.db.trendCluster.findMany({ where: { workspaceId, createdAt: { gte: new Date(sinceMs) } } }));
  }
  async listAllClusters(sinceMs: number) {
    return this.clusterRows(await this.db.trendCluster.findMany({ where: { createdAt: { gte: new Date(sinceMs) } }, take: 200_000 }));
  }
  private clusterRows(rows: Awaited<ReturnType<Db["trendCluster"]["findMany"]>>): ClusterRow[] {
    return rows.map((r) => ({ workspaceId: r.workspaceId, scanId: r.scanId, clusterKey: r.clusterKey, trendId: r.trendId, title: r.title, kind: r.kind, score: r.score, momentum: r.momentum, geoLevel: r.geoLevel ?? undefined, sources: r.sources, safetyLabel: r.safetyLabel ?? undefined, safe: r.safe, createdAt: r.createdAt.toISOString() }));
  }
  async addFeedback(rows: FeedbackRow[]) {
    if (!rows.length) return;
    await this.db.trendFeedback.createMany({ data: rows.map((r) => ({ ...r, contributingSources: r.contributingSources as never, createdAt: new Date(r.createdAt) })) });
  }
  async listFeedback(q: { workspaceId?: string; sinceMs?: number; events?: FeedbackEvent[] }) {
    const rows = await this.db.trendFeedback.findMany({
      where: { ...(q.workspaceId ? { workspaceId: q.workspaceId } : {}), ...(q.sinceMs ? { createdAt: { gte: new Date(q.sinceMs) } } : {}), ...(q.events ? { event: { in: q.events } } : {}) },
      take: 100_000,
    });
    return rows.map((r) => ({ workspaceId: r.workspaceId, scanId: r.scanId, clusterKey: r.clusterKey, trendId: r.trendId, event: r.event as FeedbackEvent, position: num(r.position), contributingSources: shares(r.contributingSources), generationId: r.generationId ?? undefined, userId: r.userId ?? undefined, createdAt: r.createdAt.toISOString() }));
  }
  async putPostLink(row: PostLinkRow) {
    const data = { ...row, contributingSources: row.contributingSources as never, publishedAt: row.publishedAt ? new Date(row.publishedAt) : null, createdAt: new Date(row.createdAt) };
    await this.db.trendPostLink.upsert({ where: { generationId: row.generationId }, create: data, update: data });
  }
  private toLink(r: { workspaceId: string; generationId: string; scanId: string; clusterKey: string; trendId: string; contributingSources: unknown; postId: string | null; publishedAt: Date | null; engagementRatio: number | null; createdAt: Date }): PostLinkRow {
    return { workspaceId: r.workspaceId, generationId: r.generationId, scanId: r.scanId, clusterKey: r.clusterKey, trendId: r.trendId, contributingSources: shares(r.contributingSources), postId: r.postId ?? undefined, publishedAt: r.publishedAt?.toISOString(), engagementRatio: num(r.engagementRatio), createdAt: r.createdAt.toISOString() };
  }
  async getPostLinkByGeneration(workspaceId: string, generationId: string) {
    const r = await this.db.trendPostLink.findFirst({ where: { workspaceId, generationId } });
    return r ? this.toLink(r) : null;
  }
  async updatePostLink(workspaceId: string, generationId: string, patch: Partial<Pick<PostLinkRow, "postId" | "publishedAt" | "engagementRatio">>) {
    await this.db.trendPostLink.updateMany({ where: { workspaceId, generationId }, data: { ...patch, ...(patch.publishedAt ? { publishedAt: new Date(patch.publishedAt) } : {}) } });
  }
  async listPostLinks(sinceMs: number) {
    return (await this.db.trendPostLink.findMany({ where: { createdAt: { gte: new Date(sinceMs) } } })).map((r) => this.toLink(r));
  }
  async putReliability(rows: ReliabilityRow[]) {
    for (const r of rows) {
      const { computedAt, ...rest } = r;
      const data = { ...rest, computedAt: new Date(computedAt) };
      await this.db.sourceReliability.upsert({ where: { weightsVersion_source_scope_geoKey: { weightsVersion: r.weightsVersion, source: r.source, scope: r.scope, geoKey: r.geoKey } }, create: data, update: data });
    }
  }
  async listReliabilityHistory(sinceMs: number) {
    return this.reliabilityRows(await this.db.sourceReliability.findMany({ where: { computedAt: { gte: new Date(sinceMs) } } }));
  }
  async listReliability(weightsVersion?: string) {
    const version = weightsVersion ?? (await this.db.sourceReliability.findFirst({ orderBy: { computedAt: "desc" }, select: { weightsVersion: true } }))?.weightsVersion;
    if (!version) return [];
    return this.reliabilityRows(await this.db.sourceReliability.findMany({ where: { weightsVersion: version } }));
  }
  private reliabilityRows(rows: Awaited<ReturnType<Db["sourceReliability"]["findMany"]>>): ReliabilityRow[] {
    return rows.map((r) => ({ weightsVersion: r.weightsVersion, source: r.source, scope: r.scope, geoKey: r.geoKey, okRateEwma: num(r.okRateEwma), healthScore: num(r.healthScore), agreementRbo: num(r.agreementRbo), corroborationRate: num(r.corroborationRate), leadLagHours: num(r.leadLagHours), uniqueContribution: num(r.uniqueContribution), alpha: r.alpha, beta: r.beta, n: r.n, priorWeight: r.priorWeight, weight: r.weight, computedAt: r.computedAt.toISOString() }));
  }
}

/* ---------------------------------- selection ---------------------------------- */

/** Postgres when the trend store is on Postgres, otherwise memory. Never throws. */
export async function getLearningStore(): Promise<LearningStore> {
  const db = prismaOf(await getTrendStore());
  return db ? new PrismaLearningStore(db) : new MemoryLearningStore();
}

export function resetLearningStore() {
  g.__sitareLearningMem = undefined;
}
