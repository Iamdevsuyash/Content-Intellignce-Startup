/**
 * Persistence for the trend pipeline's shared, non-tenant data (source cache, source health, and
 * later observations and reliability). Two implementations behind one interface, chosen like
 * `getRepository()`: PostgreSQL through Prisma when `DATABASE_URL` works, otherwise memory.
 *
 * Every method may be called concurrently from several instances; callers must treat failures as
 * "no cache / no health", never as a scan failure.
 */
import "server-only";
import type { LocalEvent } from "./events";
import type { WorkspaceLocation, WorkspaceLocationInput } from "./types";

export interface SourceCacheKey {
  source: string;
  geoKey: string;
  lang: string;
  queryHash: string;
}

export interface SourceCacheRow {
  payload: unknown;
  fetchedAt: string;
  expiresAt: string;
  leaseUntil: string | null;
}

export interface HealthRow {
  source: string;
  geoKey: string;
  day: string;
  attempts: number;
  ok: number;
  empty: number;
  error: number;
  http429: number;
  latencySamples: number[];
  p50Ms: number;
  p95Ms: number;
  itemCount: number;
  newestItemAgeH: number | null;
}

export interface TrendStore {
  readonly kind: "memory" | "postgres";
  getSourceCache(key: SourceCacheKey): Promise<SourceCacheRow | null>;
  putSourceCache(key: SourceCacheKey, payload: unknown, ttlMs: number): Promise<void>;
  /** Atomically takes the right to fetch; false when another instance holds a live lease. */
  claimSourceFetch(key: SourceCacheKey, leaseMs: number): Promise<boolean>;
  releaseSourceFetch(key: SourceCacheKey): Promise<void>;
  getHealth(source: string, geoKey: string, day: string): Promise<HealthRow | null>;
  putHealth(row: HealthRow): Promise<void>;
  listHealth(sinceDay: string): Promise<HealthRow[]>;
  /** Events stored in the database (the bundled calendar is merged in by the caller). */
  listLocalEvents(): Promise<LocalEvent[]>;
  putLocalEvents(events: LocalEvent[]): Promise<void>;
  /** Workspace-scoped: callers authorise the workspace before calling. */
  getPrimaryLocation(workspaceId: string): Promise<WorkspaceLocation | null>;
  upsertPrimaryLocation(workspaceId: string, input: WorkspaceLocationInput): Promise<WorkspaceLocation>;
}

export const cacheKeyString = (k: SourceCacheKey) => `${k.source}|${k.geoKey}|${k.lang}|${k.queryHash}`;

/* ---------------------------------- memory ---------------------------------- */

interface MemState {
  cache: Map<string, SourceCacheRow>;
  health: Map<string, HealthRow>;
  events: Map<string, LocalEvent>;
  locations: Map<string, WorkspaceLocation>;
}

const g = globalThis as unknown as {
  __sitareTrendStoreMem?: MemState;
  __sitareTrendStore?: Promise<TrendStore>;
  __sitareTrendStoreFailed?: boolean;
  __sitareLearningMem?: unknown;
};

class MemoryTrendStore implements TrendStore {
  readonly kind = "memory" as const;
  private get state(): MemState {
    return (g.__sitareTrendStoreMem ??= { cache: new Map(), health: new Map(), events: new Map(), locations: new Map() });
  }

  async getSourceCache(key: SourceCacheKey) {
    return this.state.cache.get(cacheKeyString(key)) ?? null;
  }
  async putSourceCache(key: SourceCacheKey, payload: unknown, ttlMs: number) {
    const now = Date.now();
    this.state.cache.set(cacheKeyString(key), {
      payload,
      fetchedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlMs).toISOString(),
      leaseUntil: null,
    });
  }
  async claimSourceFetch(key: SourceCacheKey, leaseMs: number) {
    const k = cacheKeyString(key);
    const now = Date.now();
    const row = this.state.cache.get(k);
    if (row?.leaseUntil && Date.parse(row.leaseUntil) > now) return false;
    this.state.cache.set(k, {
      payload: row?.payload ?? null,
      fetchedAt: row?.fetchedAt ?? new Date(now).toISOString(),
      expiresAt: row?.expiresAt ?? new Date(now).toISOString(),
      leaseUntil: new Date(now + leaseMs).toISOString(),
    });
    return true;
  }
  async releaseSourceFetch(key: SourceCacheKey) {
    const k = cacheKeyString(key);
    const row = this.state.cache.get(k);
    if (row) this.state.cache.set(k, { ...row, leaseUntil: null });
  }
  async getHealth(source: string, geoKey: string, day: string) {
    return this.state.health.get(`${source}|${geoKey}|${day}`) ?? null;
  }
  async putHealth(row: HealthRow) {
    this.state.health.set(`${row.source}|${row.geoKey}|${row.day}`, row);
  }
  async listHealth(sinceDay: string) {
    return [...this.state.health.values()].filter((r) => r.day >= sinceDay);
  }
  async listLocalEvents() {
    return [...this.state.events.values()];
  }
  async putLocalEvents(events: LocalEvent[]) {
    for (const e of events) this.state.events.set(e.id, e);
  }
  async getPrimaryLocation(workspaceId: string) {
    return this.state.locations.get(workspaceId) ?? null;
  }
  async upsertPrimaryLocation(workspaceId: string, input: WorkspaceLocationInput) {
    const prev = this.state.locations.get(workspaceId);
    const row: WorkspaceLocation = { ...input, id: prev?.id ?? `loc_${workspaceId}`, workspaceId, isPrimary: true };
    this.state.locations.set(workspaceId, row);
    return row;
  }
}

/* ---------------------------------- postgres ---------------------------------- */

type PrismaLike = import("@prisma/client").PrismaClient;

const uniqueWhere = (k: SourceCacheKey) => ({
  source_geoKey_lang_queryHash: { source: k.source, geoKey: k.geoKey, lang: k.lang, queryHash: k.queryHash },
});

class PrismaTrendStore implements TrendStore {
  readonly kind = "postgres" as const;
  constructor(readonly db: PrismaLike) {}

  async getSourceCache(key: SourceCacheKey) {
    const r = await this.db.sourceCache.findUnique({ where: uniqueWhere(key) });
    return r
      ? { payload: r.payload as unknown, fetchedAt: r.fetchedAt.toISOString(), expiresAt: r.expiresAt.toISOString(), leaseUntil: r.leaseUntil?.toISOString() ?? null }
      : null;
  }
  async putSourceCache(key: SourceCacheKey, payload: unknown, ttlMs: number) {
    const now = new Date();
    const data = { payload: payload as never, fetchedAt: now, expiresAt: new Date(now.getTime() + ttlMs), leaseUntil: null };
    await this.db.sourceCache.upsert({ where: uniqueWhere(key), create: { ...key, ...data }, update: data });
  }
  async claimSourceFetch(key: SourceCacheKey, leaseMs: number) {
    const now = new Date();
    const leaseUntil = new Date(now.getTime() + leaseMs);
    const { count } = await this.db.sourceCache.updateMany({
      where: { ...key, OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] },
      data: { leaseUntil },
    });
    if (count) return true;
    try {
      // First time this key is seen: an already-expired placeholder row carries the lease.
      await this.db.sourceCache.create({ data: { ...key, payload: {}, expiresAt: now, leaseUntil } });
      return true;
    } catch {
      return false; // another instance created or leased it first
    }
  }
  async releaseSourceFetch(key: SourceCacheKey) {
    await this.db.sourceCache.updateMany({ where: { ...key }, data: { leaseUntil: null } });
  }
  async getHealth(source: string, geoKey: string, day: string) {
    const r = await this.db.sourceHealthDaily.findUnique({ where: { source_geoKey_day: { source, geoKey, day } } });
    return r ? toHealth(r) : null;
  }
  async putHealth(row: HealthRow) {
    const data = { ...row, latencySamples: row.latencySamples as never };
    await this.db.sourceHealthDaily.upsert({
      where: { source_geoKey_day: { source: row.source, geoKey: row.geoKey, day: row.day } },
      create: data,
      update: data,
    });
  }
  async listHealth(sinceDay: string) {
    return (await this.db.sourceHealthDaily.findMany({ where: { day: { gte: sinceDay } } })).map(toHealth);
  }
  async listLocalEvents() {
    const rows = await this.db.localEvent.findMany();
    return rows.map(
      (r): LocalEvent => ({
        id: r.id,
        name: r.name,
        aliases: r.aliases,
        kind: r.kind as LocalEvent["kind"],
        states: r.states,
        cities: r.cities,
        startDate: r.startDate,
        endDate: r.endDate,
        year: r.year,
        leadDays: r.leadDays,
        peakDays: r.peakDays,
        industryAffinity: (r.industryAffinity ?? {}) as Record<string, number>,
        sensitivity: r.sensitivity === "solemn" ? "solemn" : "celebration",
        source: r.source,
      }),
    );
  }
  async putLocalEvents(events: LocalEvent[]) {
    for (const e of events) {
      const data = { ...e, industryAffinity: e.industryAffinity as never };
      await this.db.localEvent.upsert({ where: { id: e.id }, create: data, update: data });
    }
  }
  async getPrimaryLocation(workspaceId: string) {
    const r = await this.db.workspaceLocation.findFirst({ where: { workspaceId, isPrimary: true }, orderBy: { updatedAt: "desc" } });
    return r ? toLocation(r) : null;
  }
  async upsertPrimaryLocation(workspaceId: string, input: WorkspaceLocationInput) {
    const { confirmedAt, ...rest } = input;
    const data = { ...rest, isPrimary: true, confirmedAt: confirmedAt ? new Date(confirmedAt) : null };
    const existing = await this.db.workspaceLocation.findFirst({ where: { workspaceId, isPrimary: true } });
    const row = existing
      ? await this.db.workspaceLocation.update({ where: { id: existing.id }, data })
      : await this.db.workspaceLocation.create({ data: { ...data, workspaceId } });
    return toLocation(row);
  }
}

function toLocation(r: import("@prisma/client").WorkspaceLocation): WorkspaceLocation {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    isPrimary: r.isPrimary,
    countryCode: r.countryCode,
    stateCode: r.stateCode,
    stateName: r.stateName,
    district: r.district ?? undefined,
    city: r.city,
    cityCanonical: r.cityCanonical,
    locality: r.locality ?? undefined,
    pincode: r.pincode ?? undefined,
    lat: r.lat ?? undefined,
    lng: r.lng ?? undefined,
    geoSource: r.geoSource,
    customerLanguages: r.customerLanguages,
    serviceRadiusKm: r.serviceRadiusKm,
    metroCluster: r.metroCluster ?? undefined,
    xWoeid: r.xWoeid ?? undefined,
    confirmedAt: r.confirmedAt?.toISOString() ?? null,
  };
}

function toHealth(r: import("@prisma/client").SourceHealthDaily): HealthRow {
  return {
    source: r.source,
    geoKey: r.geoKey,
    day: r.day,
    attempts: r.attempts,
    ok: r.ok,
    empty: r.empty,
    error: r.error,
    http429: r.http429,
    latencySamples: Array.isArray(r.latencySamples) ? (r.latencySamples as number[]) : [],
    p50Ms: r.p50Ms,
    p95Ms: r.p95Ms,
    itemCount: r.itemCount,
    newestItemAgeH: r.newestItemAgeH,
  };
}

/* ---------------------------------- selection ---------------------------------- */

export function getTrendStore(): Promise<TrendStore> {
  return (g.__sitareTrendStore ??= (async () => {
    if (process.env.DATABASE_URL && !g.__sitareTrendStoreFailed && process.env.SITARE_FORCE_STATIC !== "true") {
      try {
        const { getPrismaClient } = await import("@/lib/data/prisma-client");
        const client = getPrismaClient();
        await client.$queryRaw`SELECT 1`;
        return new PrismaTrendStore(client);
      } catch (err) {
        g.__sitareTrendStoreFailed = true;
        console.warn("[sitare/trends] database unavailable, using in-memory trend store:", err instanceof Error ? err.message : err);
      }
    }
    return new MemoryTrendStore();
  })());
}

/** The Prisma client behind a Postgres store, or null for the in-memory store. */
export function prismaOf(store: TrendStore): PrismaLike | null {
  return store instanceof PrismaTrendStore ? store.db : null;
}

/** Test helper: drops all in-memory cache/health/learning data and the chosen store, so the next call re-selects. */
export function resetTrendStore() {
  g.__sitareLearningMem = undefined;
  g.__sitareTrendStoreMem = undefined;
  g.__sitareTrendStore = undefined;
  g.__sitareTrendStoreFailed = false;
}
