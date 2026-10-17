/**
 * Shared source cache with single-flight. One scan per city per window fetches a source; every
 * other scan (same instance or not) reuses the stored answer.
 *
 *   in-process: concurrent callers of the same key share one promise
 *   cross-instance: a lease row (`claimSourceFetch`); waiters poll the cache for the result
 *
 * Cache or database trouble never fails a source: we fall back to fetching directly.
 */
import "server-only";
import { createHash } from "node:crypto";
import { cacheKeyString, getTrendStore, type SourceCacheKey, type TrendStore } from "./store";

const LEASE_MS = 45_000;
const WAIT_STEP_MS = 400;

const g = globalThis as unknown as { __sitareInflight?: Map<string, Promise<CachedResult<unknown>>> };
const inflight = (g.__sitareInflight ??= new Map());

export interface CachedResult<T> {
  value: T;
  cached: boolean;
}

export function queryHash(parts: unknown): string {
  return createHash("sha1").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), reject(signal.reason)), { once: true });
  });
}

const isPlaceholder = (p: unknown) => p === null || (typeof p === "object" && !Array.isArray(p) && Object.keys(p as object).length === 0);

async function readFresh<T>(store: TrendStore, key: SourceCacheKey): Promise<T | undefined> {
  const row = await store.getSourceCache(key);
  if (row && Date.parse(row.expiresAt) > Date.now() && !isPlaceholder(row.payload)) return row.payload as T;
  return undefined;
}

/**
 * Returns the cached value for `key`, or runs `fetcher` once (per key, across instances) and stores
 * its result for `ttlMs`. `shouldStore` lets callers skip caching empty answers.
 */
export function cachedSourceFetch<T>(
  key: SourceCacheKey,
  ttlMs: number,
  fetcher: () => Promise<T>,
  opts: { signal?: AbortSignal; shouldStore?: (v: T) => boolean } = {},
): Promise<CachedResult<T>> {
  const k = cacheKeyString(key);
  const existing = inflight.get(k);
  if (existing) return existing as Promise<CachedResult<T>>;

  const run = (async (): Promise<CachedResult<T>> => {
    let store: TrendStore | null = null;
    try {
      store = await getTrendStore();
      const hit = await readFresh<T>(store, key);
      if (hit !== undefined) return { value: hit, cached: true };
    } catch (err) {
      console.warn("[sitare/trends] source cache read failed:", err instanceof Error ? err.message : err);
      store = null;
    }
    if (!store) return { value: await fetcher(), cached: false };

    let claimed = false;
    try {
      claimed = await store.claimSourceFetch(key, LEASE_MS);
    } catch {
      claimed = true; // cannot coordinate; fetch rather than fail
    }
    if (!claimed) {
      // Another instance is fetching: wait for its answer, then give up and fetch ourselves.
      const deadline = Date.now() + LEASE_MS;
      while (Date.now() < deadline) {
        await sleep(WAIT_STEP_MS, opts.signal);
        try {
          const hit = await readFresh<T>(store, key);
          if (hit !== undefined) return { value: hit, cached: true };
          const row = await store.getSourceCache(key);
          if (!row?.leaseUntil || Date.parse(row.leaseUntil) <= Date.now()) break; // lease dropped or expired
        } catch {
          break;
        }
      }
    }
    try {
      const value = await fetcher();
      if (!opts.shouldStore || opts.shouldStore(value)) {
        await store.putSourceCache(key, value, ttlMs).catch((e) => console.warn("[sitare/trends] source cache write failed:", e instanceof Error ? e.message : e));
      } else {
        await store.releaseSourceFetch(key).catch(() => {});
      }
      return { value, cached: false };
    } catch (err) {
      await store.releaseSourceFetch(key).catch(() => {});
      throw err;
    }
  })();

  inflight.set(k, run as Promise<CachedResult<unknown>>);
  const clear = () => void inflight.delete(k);
  run.then(clear, clear);
  return run;
}
