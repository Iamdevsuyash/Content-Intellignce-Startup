/**
 * An error's message plus its underlying cause, e.g. `fetch failed (ECONNRESET)`. Node's fetch
 * reports every network problem as "fetch failed"; the cause says which one.
 */
export function errorMessage(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = (err as { cause?: { code?: unknown; message?: unknown } }).cause;
  const detail = typeof cause?.code === "string" ? cause.code : typeof cause?.message === "string" && cause.message !== err.message ? cause.message : undefined;
  return detail ? `${err.message} (${detail})` : err.message;
}
