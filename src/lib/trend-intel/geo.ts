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
