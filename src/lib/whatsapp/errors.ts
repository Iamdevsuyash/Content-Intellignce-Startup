/**
 * What a failed Meta send means for retrying. Meta has no idempotency key, so a retry is only safe when
 * the failure proves the message was not accepted. A timeout or dropped connection proves nothing:
 * the message may have gone out, so it is recorded as an unknown outcome and never retried.
 */

export type FailureKind = "transient" | "permanent" | "unknown";

/** Throttling and temporary-outage codes (Meta Cloud API error codes). The request was rejected, so a retry cannot duplicate it. */
const TRANSIENT_CODES = new Set([1, 2, 4, 17, 32, 613, 80007, 130429, 131016, 131056]);

/** Errors about the account or token, not the recipient: continuing would only repeat the failure. */
const ACCOUNT_CODES = new Set([190, 102, 131031, 131042, 133010]);

export interface MetaFailure {
  httpStatus?: number;
  code?: number;
  message: string;
  /** Meta answered with a JSON error body (so the request reached it and was rejected). */
  hadErrorBody: boolean;
  /** The request failed before any answer (timeout, DNS, reset). */
  network?: boolean;
}

export function classifyFailure(f: MetaFailure): FailureKind {
  if (f.network) return "unknown";
  if (f.code !== undefined && TRANSIENT_CODES.has(f.code)) return "transient";
  if (f.httpStatus === 429) return "transient";
  if (f.httpStatus !== undefined && f.httpStatus >= 500) return f.hadErrorBody ? "transient" : "unknown";
  return "permanent";
}

/** True when the failure means the whole account is unusable right now (expired token, locked, unpaid). */
export function isAccountLevelFailure(f: Pick<MetaFailure, "code" | "httpStatus">): boolean {
  return (f.code !== undefined && ACCOUNT_CODES.has(f.code)) || f.httpStatus === 401;
}

export const MAX_ATTEMPTS = 3;

/** Exponential backoff in milliseconds after `attemptsMade` failed attempts (1 → 30 s, 2 → 60 s, capped at 15 min). */
export function backoffMs(attemptsMade: number): number {
  return Math.min(15 * 60_000, 30_000 * 2 ** (attemptsMade - 1));
}
