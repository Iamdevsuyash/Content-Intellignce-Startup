/**
 * Request budgets per provider, API key and model, so calls stay inside rate limits instead of
 * hitting them: requests per minute (RPM) and per day (RPD) are counted in memory, a key that
 * still has room is chosen for each call, and a model whose every key is used up is skipped
 * (callers then try the next model in their chain).
 *
 * Gemini's free tier limits each Google Cloud project per model (e.g. 5 RPM / 20 RPD for Flash,
 * 15 / 500 for Flash-Lite, 3 / 10 for TTS), and daily quotas reset at midnight Pacific time. Keys
 * from the same project share one budget, so only keys from different projects add capacity.
 *
 * The budgets are a best effort: counts live in this process (a restart or a second server
 * instance starts from zero), so a 429 from the provider is also recorded and respected
 * (`noteRateLimited`), using the provider's own retry delay when it gives one.
 */

export interface ModelLimits {
  rpm?: number;
  rpd?: number;
}

/**
 * Gemini API free tier, as shown in AI Studio's rate-limit page on 2026-10-08. Matched by longest
 * model-id prefix. Paid tiers are far higher: set `AI_RATE_LIMITS=off`, or override entries.
 */
const GEMINI_FREE_TIER: Record<string, ModelLimits> = {
  "gemini-3.8-flash-tts": { rpm: 3, rpd: 10 },
  "gemini-3.8-flash-lite-tts": { rpm: 3, rpd: 10 },
  "gemini-3.8-flash": { rpm: 5, rpd: 20 },
  "gemini-3.7-flash": { rpm: 5, rpd: 20 },
  "gemini-3.6-flash": { rpm: 5, rpd: 20 },
  "gemini-3.5-flash": { rpm: 5, rpd: 20 },
  "gemini-3.5-flash-lite": { rpm: 15, rpd: 500 },
  "gemini-3.1-flash-lite": { rpm: 15, rpd: 500 },
  "gemma-4": { rpm: 30, rpd: 14_400 },
};

/**
 * Budget for a model, or null when unlimited (unknown model, or limits turned off).
 * `AI_RATE_LIMITS`: `off`, or comma-separated `model=rpm/rpd` entries (either side may be empty)
 * that override or extend the built-in table, e.g. `gemini-3.5-flash=1000/10000`.
 */
export function limitsFor(provider: string, model: string): ModelLimits | null {
  const setting = (process.env.AI_RATE_LIMITS ?? "").trim();
  if (/^(off|none|false)$/i.test(setting)) return null;
  const table: Record<string, ModelLimits> = provider === "gemini" ? { ...GEMINI_FREE_TIER } : {};
  for (const entry of setting.split(",").map((e) => e.trim()).filter(Boolean)) {
    const m = /^([^=]+)=(\d*)\/(\d*)$/.exec(entry);
    if (m) table[m[1].trim()] = { ...(m[2] ? { rpm: Number(m[2]) } : {}), ...(m[3] ? { rpd: Number(m[3]) } : {}) };
  }
  const id = model.toLowerCase().replace(/^models\//, "");
  const prefix = Object.keys(table)
    .filter((p) => id.startsWith(p))
    .sort((a, b) => b.length - a.length)[0];
  return prefix ? table[prefix] : null;
}

interface Usage {
  /** Send times within the last minute. */
  recent: number[];
  /** Pacific calendar day the count belongs to. */
  day: string;
  count: number;
  /** Set from a 429: no requests before this time. */
  blockedUntil: number;
}

const usage = new Map<string, Usage>();
const cursors = new Map<string, number>();

function usageOf(provider: string, key: string, model: string, now: number): Usage {
  const id = `${provider}|${key}|${model}`;
  let u = usage.get(id);
  const day = pacificDay(now);
  if (!u) {
    u = { recent: [], day, count: 0, blockedUntil: 0 };
    usage.set(id, u);
  }
  if (u.day !== day) Object.assign(u, { day, count: 0 });
  u.recent = u.recent.filter((t) => now - t < 60_000);
  return u;
}

export type Slot = { key: string } | { waitMs: number } | { exhausted: true; reason: string };

/**
 * A key with room for one more request to `model` now (round-robin among those with room), or how
 * long until one has room (per-minute limits), or `exhausted` when every key is out for the day.
 */
export function pickSlot(provider: string, keys: string[], model: string, now = Date.now()): Slot {
  if (!keys.length) return { exhausted: true, reason: "no API key" };
  const limits = limitsFor(provider, model);
  const cursorId = `${provider}|${model}`;
  const start = cursors.get(cursorId) ?? 0;
  let soonest = Infinity;
  let dayLimited = 0;
  for (let i = 0; i < keys.length; i++) {
    const idx = (start + i) % keys.length;
    const u = usageOf(provider, keys[idx], model, now);
    if (u.blockedUntil > now) {
      soonest = Math.min(soonest, u.blockedUntil - now);
      if (u.blockedUntil >= nextQuotaReset(now) - 1000) dayLimited++;
      continue;
    }
    if (limits?.rpd !== undefined && u.count >= limits.rpd) {
      dayLimited++;
      continue;
    }
    if (limits?.rpm !== undefined && u.recent.length >= limits.rpm) {
      soonest = Math.min(soonest, 60_000 - (now - u.recent[0]) + 50);
      continue;
    }
    cursors.set(cursorId, (idx + 1) % keys.length);
    return { key: keys[idx] };
  }
  if (dayLimited === keys.length) return { exhausted: true, reason: `the daily quota for ${model} is used up on every key` };
  return { waitMs: Math.max(0, Math.round(soonest)) };
}

/** Count a request as it is sent. */
export function noteRequest(provider: string, key: string, model: string, now = Date.now()) {
  const u = usageOf(provider, key, model, now);
  u.recent.push(now);
  u.count++;
}

/**
 * Respect a provider's 429: a daily quota blocks the key for the model until the reset (or the
 * provider's retry delay), a per-minute one for its retry delay (else 60 s).
 */
export function noteRateLimited(provider: string, key: string, model: string, info: { daily?: boolean; retryAfterMs?: number }, now = Date.now()) {
  const u = usageOf(provider, key, model, now);
  const until = info.daily ? Math.max(nextQuotaReset(now), now + (info.retryAfterMs ?? 0)) : now + (info.retryAfterMs ?? 60_000);
  u.blockedUntil = Math.max(u.blockedUntil, until);
  if (info.daily) u.count = Math.max(u.count, limitsFor(provider, model)?.rpd ?? u.count);
}

/** Requests sent today per model (all keys), for the Settings page and logs. */
export function quotaSnapshot(provider: string, now = Date.now()): { model: string; usedToday: number; limits: ModelLimits | null; blocked: boolean }[] {
  const byModel = new Map<string, { used: number; blocked: boolean }>();
  const day = pacificDay(now);
  for (const [id, u] of usage) {
    const [p, , model] = id.split("|");
    if (p !== provider) continue;
    const row = byModel.get(model) ?? { used: 0, blocked: false };
    row.used += u.day === day ? u.count : 0;
    row.blocked ||= u.blockedUntil > now;
    byModel.set(model, row);
  }
  return [...byModel].map(([model, r]) => ({ model, usedToday: r.used, limits: limitsFor(provider, model), blocked: r.blocked }));
}

/** Forget all counts (tests). */
export function resetQuotaState() {
  usage.clear();
  cursors.clear();
}

/** The Pacific calendar day of `ms`, e.g. "2026-10-08" (Gemini's daily quotas reset at Pacific midnight). */
export function pacificDay(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
}

/** The next Pacific midnight after `ms`. */
export function nextQuotaReset(ms: number): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(ms)
      .map((p) => [p.type, p.value]),
  );
  const elapsed = ((Number(parts.hour) % 24) * 3600 + Number(parts.minute) * 60 + Number(parts.second)) * 1000 + (ms % 1000);
  return ms - elapsed + 24 * 3600 * 1000;
}

/**
 * Gemini's 429 body: a `QuotaFailure` whose quotaId names the window (`…PerDay…` or
 * `…PerMinute…`) and a `RetryInfo` delay such as "21668s" (until the daily reset).
 */
export function parseGeminiRateLimit(body: string): { daily: boolean; retryAfterMs?: number } {
  try {
    const details = (JSON.parse(body) as { error?: { details?: { "@type"?: string; violations?: { quotaId?: string }[]; retryDelay?: string }[] } }).error?.details ?? [];
    const ids = details.flatMap((d) => d.violations?.map((v) => v.quotaId ?? "") ?? []);
    const delay = details.find((d) => d.retryDelay)?.retryDelay;
    const seconds = delay ? Number.parseFloat(delay) : NaN;
    return { daily: ids.some((id) => /PerDay/i.test(id)), ...(Number.isFinite(seconds) ? { retryAfterMs: Math.ceil(seconds * 1000) } : {}) };
  } catch {
    return { daily: false };
  }
}

/** A standard `retry-after` header (seconds) on a 429, as OpenAI and Anthropic send. */
export function retryAfter(res: Response): { daily: boolean; retryAfterMs?: number } {
  const seconds = Number(res.headers.get("retry-after"));
  return { daily: false, ...(Number.isFinite(seconds) && seconds > 0 ? { retryAfterMs: Math.ceil(seconds * 1000) } : {}) };
}
