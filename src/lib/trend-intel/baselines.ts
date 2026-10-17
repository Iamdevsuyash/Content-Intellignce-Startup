/**
 * Loads per-source popularity baselines from the last 30 days of observations. Impure (reads the
 * learning store); the maths is in `rank.ts` (`computeBaseline`, `chooseBaseline`).
 */
import "server-only";
import { getLearningStore } from "./learning-store";
import { chooseBaseline, computeBaseline, type Baseline, type BaselineScope } from "./rank";
import type { ResolvedLocation, TrendSignal, TrendSourceId } from "./types";

export const BASELINE_WINDOW_DAYS = 30;

/** Geography keys of a location by scope: country `IN`, state `IN-MH`, city `IN-MH:pune`. */
export function scopeKeys(location: Pick<ResolvedLocation, "geoKeys" | "country" | "regionCode">): Partial<Record<BaselineScope, string>> {
  const keys = location.geoKeys ?? [location.country];
  return { country: keys[0], state: location.regionCode ? keys.find((k) => k === location.regionCode) : undefined, city: keys.find((k) => k.includes(":") && k.split(":").length === 2) };
}

/** Baseline per source present in `signals`; null where history is too thin (callers fall back to the scan). */
export async function loadBaselines(signals: TrendSignal[], location: ResolvedLocation, now: number): Promise<Partial<Record<TrendSourceId, Baseline | null>>> {
  const out: Partial<Record<TrendSourceId, Baseline | null>> = {};
  try {
    const store = await getLearningStore();
    const keys = scopeKeys(location);
    const geoKeys = Object.values(keys).filter((k): k is string => Boolean(k));
    const sinceMs = now - BASELINE_WINDOW_DAYS * 86_400_000;
    for (const source of new Set(signals.map((s) => s.source))) {
      const rows = await store.listObservations({ source, geoKeys, sinceMs });
      const byScope: Partial<Record<BaselineScope, Baseline>> = {};
      for (const scope of ["city", "state", "country"] as const) {
        const key = keys[scope];
        if (key) byScope[scope] = computeBaseline(rows.filter((r) => r.geoKey === key && r.rawVolume !== undefined).map((r) => r.rawVolume!));
      }
      out[source] = chooseBaseline(byScope)?.baseline ?? null;
    }
  } catch (err) {
    console.warn("[sitare/trends] baselines unavailable, using within-scan popularity:", err instanceof Error ? err.message : err);
  }
  return out;
}
