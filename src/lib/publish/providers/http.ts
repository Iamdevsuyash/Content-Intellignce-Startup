/**
 * One place for the direct adapters' HTTP: a timeout, a dropped connection reported as a retryable
 * `PublishProviderError`, and JSON parsing that tolerates an empty or non-JSON error body.
 */
import { PublishProviderError, type PublishProviderName } from "../types";

export const TIMEOUT_MS = 60_000;

export interface HttpResult<T = Record<string, unknown>> {
  status: number;
  ok: boolean;
  headers: Headers;
  body: T;
}

/** `retryNetwork: false` for a step that must not be repeated blindly (it may have taken effect). */
export async function http<T = Record<string, unknown>>(provider: PublishProviderName, what: string, url: string, init: RequestInit = {}, retryNetwork = true): Promise<HttpResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    throw new PublishProviderError(`${what} could not be reached: ${err instanceof Error ? err.message : String(err)}`, provider, undefined, retryNetwork);
  }
  const text = await res.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    // Non-JSON: fine for an error page or an empty 200 (a resumable-upload step answers with no body).
  }
  return { status: res.status, ok: res.ok, headers: res.headers, body: body as T };
}

export const formBody = (fields: Record<string, string | undefined>): string => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) p.set(k, v);
  return p.toString();
};

export const FORM_HEADERS = { "content-type": "application/x-www-form-urlencoded", accept: "application/json" };
