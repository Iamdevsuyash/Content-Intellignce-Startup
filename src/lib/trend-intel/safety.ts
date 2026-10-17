/**
 * Batched multilingual safety classification of trend titles, on top of the regex rules in
 * `rank.ts` (which stay as a pre-block and are never relaxed here).
 *
 *   regex says unsafe          → unsafe, no model call
 *   model label is a bad label → unsafe  (tragedy, crime, politics, communal, adult, gambling, health_misinfo)
 *   model unsure (< 0.7)       → unsafe
 *   model unavailable / failed → unsafe  (fail closed)
 *   no model configured at all → the regex verdict stands, as before (nothing to fail)
 *
 * Weather and calendar signals are deterministic and carry no user-written text, so they skip the
 * model. Enabled with TREND_SAFETY_LLM=true.
 */
import { z } from "zod";
import { runAITask } from "@/lib/ai/client";
import { resolveProviderConfig, type AIRequestOverrides } from "@/lib/ai/config";
import type { RankedTrend } from "./types";

export const SAFETY_LABELS = ["tragedy", "crime", "politics", "communal", "adult", "gambling", "health_misinfo", "celebration", "safe"] as const;
export type SafetyLabel = (typeof SAFETY_LABELS)[number];
export const SAFE_LABELS: ReadonlySet<string> = new Set(["celebration", "safe"]);
export const SAFETY_MIN_CONFIDENCE = 0.7;
export const SAFETY_BATCH = 40;
export const SAFETY_TIMEOUT_MS = 20_000;

const item = z.object({
  key: z.string().trim(),
  label: z.string().transform((s) => s.trim().toLowerCase()),
  confidence: z.coerce.number().min(0).max(1).catch(0),
});
export const safetyResponseSchema = z.object({ items: z.array(item).max(100) });
export type SafetyItem = z.infer<typeof item>;

export interface SafetyVerdict {
  safe: boolean;
  reason?: string;
  /** Label to persist on the cluster (a `SAFETY_LABELS` value, or "unclassified"). */
  label: string;
}

/** Maps a regex rule reason to a persisted label. */
export function labelFromReason(reason: string | undefined): string {
  if (!reason) return "safe";
  if (/death|tragedy|accident|disaster|violence|war/.test(reason)) return "tragedy";
  if (/crime|legal/.test(reason)) return "crime";
  if (/politic/.test(reason)) return "politics";
  if (/religion|caste|communal/.test(reason)) return "communal";
  if (/adult|substance/.test(reason)) return "adult";
  if (/gambl/.test(reason)) return "gambling";
  if (/misinformation/.test(reason)) return "health_misinfo";
  return "unclassified";
}

/** Combines the regex verdict with the model's label for one trend. Pure. */
export function decideSafety(regex: RankedTrend["safety"], modelItem: SafetyItem | undefined): SafetyVerdict {
  if (!regex.safe) return { safe: false, reason: regex.reason, label: labelFromReason(regex.reason) };
  if (!modelItem) return { safe: false, reason: "safety check unavailable", label: "unclassified" };
  if (!(SAFETY_LABELS as readonly string[]).includes(modelItem.label)) return { safe: false, reason: "safety label not recognised", label: "unclassified" };
  if (!SAFE_LABELS.has(modelItem.label)) return { safe: false, reason: `ai: ${modelItem.label}`, label: modelItem.label };
  if (modelItem.confidence < SAFETY_MIN_CONFIDENCE) return { safe: false, reason: "safety check not confident", label: modelItem.label };
  return { safe: true, label: modelItem.label };
}

/** Conditions and calendar events carry no scraped user text; they are safe by construction. */
export const needsModelCheck = (t: RankedTrend) => t.kind !== "condition" && t.kind !== "event";

export function buildSafetyMessages(keyed: { key: string; trend: RankedTrend }[]) {
  return [
    {
      role: "system" as const,
      content:
        "You are a brand-safety reviewer for Indian local businesses. You label trending topics so a business never posts about a tragedy, crime, politics or communal tension. Topics may be in English, Hindi, Marathi, Bengali, Tamil, Telugu, Kannada, Malayalam, Gujarati, Punjabi or Hinglish (romanised Hindi). Judge the meaning, not just keywords. Be strict: if a topic could be read as one of the unsafe labels, use that label.",
    },
    {
      role: "user" as const,
      content: [
        `Label each topic with exactly one of: ${SAFETY_LABELS.join(", ")}.`,
        "- tragedy: deaths, accidents, disasters, war, terror, violence",
        "- crime: crime, arrests, scams, court cases, allegations",
        "- politics: parties, leaders, elections, government controversy, protests",
        "- communal: religion, caste or community conflict (NOT festival greetings)",
        "- adult: sexual or explicit content, alcohol, drugs",
        "- gambling: betting, casinos, lotteries",
        "- health_misinfo: medical misinformation, miracle cures, panic claims",
        "- celebration: festivals, weddings, achievements, happy public events",
        "- safe: ordinary topics a local business can talk about",
        'Give your confidence 0 to 1 (use below 0.7 if you are unsure).',
        'Return JSON only: {"items":[{"key":"T1","label":"safe","confidence":0.9}]}',
        "",
        keyed.map((k) => `${k.key}: "${k.trend.title}"${k.trend.summary ? ` — ${k.trend.summary.slice(0, 160)}` : ""}`).join("\n"),
      ].join("\n"),
    },
  ];
}

/** The offline answer when no model can be reached: not confident about anything, so nothing passes. */
export function mockSafety(keyed: { key: string }[]): { items: SafetyItem[] } {
  return { items: keyed.map((k) => ({ key: k.key, label: "safe", confidence: 0.5 })) };
}

export interface ClassifyOptions {
  overrides?: AIRequestOverrides;
  timeoutMs?: number;
  /** Inject for tests. */
  runner?: typeof runAITask;
}

export interface ClassifyResult {
  verdicts: Map<string, SafetyVerdict>;
  /** "model": the LLM was consulted; "regex-only": no model configured, regex verdicts stand. */
  mode: "model" | "regex-only";
  failedBatches: number;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("safety check timed out")), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

/** Classifies the regex-safe trends that carry scraped text; everything else keeps its regex verdict. */
export async function classifyTrends(trends: RankedTrend[], opts: ClassifyOptions = {}): Promise<ClassifyResult> {
  const verdicts = new Map<string, SafetyVerdict>();
  const regexVerdict = (t: RankedTrend): SafetyVerdict => (t.safety.safe ? { safe: true, label: t.kind === "event" ? "celebration" : "safe" } : { safe: false, reason: t.safety.reason, label: labelFromReason(t.safety.reason) });
  for (const t of trends) if (!t.safety.safe || !needsModelCheck(t)) verdicts.set(t.id, regexVerdict(t));
  const pending = trends.filter((t) => t.safety.safe && needsModelCheck(t));

  const provider = resolveProviderConfig(opts.overrides).provider;
  if (provider === "mock" && !opts.runner) {
    for (const t of pending) verdicts.set(t.id, regexVerdict(t));
    return { verdicts, mode: "regex-only", failedBatches: 0 };
  }

  const run = opts.runner ?? runAITask;
  let failedBatches = 0;
  for (let i = 0; i < pending.length; i += SAFETY_BATCH) {
    const chunk = pending.slice(i, i + SAFETY_BATCH);
    const keyed = chunk.map((trend, j) => ({ key: `T${j + 1}`, trend }));
    const byKey = new Map(keyed.map((k) => [k.key, k.trend.id]));
    let items: SafetyItem[] = [];
    try {
      const res = await withTimeout(
        run<{ items: SafetyItem[] }>({ task: "trends.safety", schema: safetyResponseSchema, messages: buildSafetyMessages(keyed), temperature: 0, maxTokens: 1500, overrides: opts.overrides, mock: () => mockSafety(keyed) }),
        opts.timeoutMs ?? SAFETY_TIMEOUT_MS,
      );
      items = res.data.items;
      if (res.meta.mock && res.meta.fallbackReason) failedBatches++;
    } catch (err) {
      failedBatches++;
      console.warn("[sitare/trends] safety classification failed, failing closed:", err instanceof Error ? err.message : err);
    }
    const answered = new Map<string, SafetyItem>();
    for (const it of items) if (byKey.has(it.key) && !answered.has(it.key)) answered.set(it.key, it);
    for (const k of keyed) verdicts.set(k.trend.id, decideSafety(k.trend.safety, answered.get(k.key)));
  }
  return { verdicts, mode: "model", failedBatches };
}

/** Applies verdicts to ranked trends. Never turns an unsafe trend safe. */
export function applySafety(trends: RankedTrend[], verdicts: Map<string, SafetyVerdict>): RankedTrend[] {
  return trends.map((t) => {
    const v = verdicts.get(t.id);
    if (!v || v.safe || !t.safety.safe) return t;
    return { ...t, safety: { safe: false, reason: v.reason } };
  });
}

/** Persistable labels by trend id. */
export const labelsOf = (verdicts: Map<string, SafetyVerdict>): Record<string, string> => Object.fromEntries([...verdicts].map(([id, v]) => [id, v.label]));

export const safetyLlmEnabled = (env: Record<string, string | undefined>) => /^(1|true|yes|on)$/i.test((env.TREND_SAFETY_LLM ?? "").trim());
