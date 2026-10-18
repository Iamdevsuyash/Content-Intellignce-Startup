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

/** Prisma: database unreachable, timed out, connection closed, connection pool timeout. */
const PRISMA_CONNECTION_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);
const NETWORK_FAILURE = /fetch failed|can't reach database server|server has closed the connection|EAI_AGAIN|ENETUNREACH|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|socket hang up/i;

/** The network or a connection failed, not the request itself: trying again may work. */
export function isNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: unknown }).code;
  return (typeof code === "string" && PRISMA_CONNECTION_CODES.has(code)) || NETWORK_FAILURE.test(errorMessage(err));
}

/**
 * Run `fn`, retrying network failures after each delay in turn, so a dropped connection or a DNS
 * hiccup does not throw away minutes of finished work. Any other error is thrown at once.
 */
export async function retryOnNetworkError<T>(fn: () => Promise<T>, delaysMs: readonly number[] = [1_000, 3_000, 8_000]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= delaysMs.length || !isNetworkError(err)) throw err;
      await new Promise((resolve) => setTimeout(resolve, delaysMs[attempt]));
    }
  }
}
