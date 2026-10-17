/**
 * Geography keys for caching and health. Pure. Keys are hierarchical, most general first:
 * `IN`, `IN-MH`, `IN-MH:pune`.
 */
import { SOURCE_REGISTRY } from "./registry";
import type { GeoLevel, LocalityLevel, ResolvedLocation, TrendSourceId } from "./types";

export const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

/** `IN`, `IN-MH`, `IN-MH:pune` for a resolved location (state level omitted when unknown). */
export function geoKeyChain(location: ResolvedLocation): string[] {
  const chain = [location.country];
  const state = location.regionCode;
  if (state) chain.push(state);
  const city = slug(location.city);
  if (city) chain.push(`${state ?? location.country}:${city}`);
  return chain;
}

/** The key a source's answer depends on: its most local supported level that we can resolve. */
export function cacheGeoKey(source: TrendSourceId, location: ResolvedLocation): string {
  const levels = SOURCE_REGISTRY[source].geoLevelsSupported;
  const chain = geoKeyChain(location);
  if (levels.includes("city") && slug(location.city)) return chain[chain.length - 1];
  if (levels.includes("region") && location.regionCode) return location.regionCode;
  return location.country;
}

export function toGeoLevel(level: LocalityLevel): GeoLevel {
  return level === "region" ? "state" : level;
}

export function geoKeyForLocality(level: LocalityLevel, location: ResolvedLocation): string {
  const chain = geoKeyChain(location);
  if (level === "city") return chain[chain.length - 1];
  if (level === "region") return location.regionCode ?? chain[0];
  return chain[0];
}

export interface FallbackLevel<L = string> {
  level: L;
  key: string;
}

export interface FallbackResult<T, L = string> {
  items: T[];
  /** The level that produced `items`; null when every level was empty. */
  levelUsed: L | null;
  tried: { level: L; key: string; count: number; error?: string }[];
}

/**
 * Hierarchical fallback: tries `levels` in order (most local first) until one returns at least
 * `minItems`. A level that throws counts as empty and is recorded in `tried`. If none reaches the
 * minimum, the largest non-empty answer is returned. The helper does no I/O itself.
 */
export async function fetchWithFallback<T, L = string>(levels: FallbackLevel<L>[], fetcher: (level: FallbackLevel<L>) => Promise<T[]>, minItems = 3): Promise<FallbackResult<T, L>> {
  const tried: FallbackResult<T, L>["tried"] = [];
  let best: { items: T[]; level: L } | null = null;
  for (const level of levels) {
    try {
      const items = await fetcher(level);
      tried.push({ level: level.level, key: level.key, count: items.length });
      if (items.length >= minItems) return { items, levelUsed: level.level, tried };
      if (items.length && (!best || items.length > best.items.length)) best = { items, level: level.level };
    } catch (err) {
      tried.push({ level: level.level, key: level.key, count: 0, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return { items: best?.items ?? [], levelUsed: best?.level ?? null, tried };
}
