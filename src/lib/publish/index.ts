/**
 * Sitare publishing layer: provider-agnostic, server-only. The app calls `publishPost` and
 * `fetchPostInsights`; it never talks to a publishing provider directly.
 *
 * `PUBLISH_PROVIDER=ayrshare|mock|none`. When unset, Ayrshare is used if `AYRSHARE_API_KEY` is set;
 * otherwise publishing is off. `mock` posts to a fake URL for demos and tests and is never chosen
 * automatically.
 */
import "server-only";
import { errorMessage } from "@/lib/errors";
import type { Platform } from "@/lib/types";
import { ayrsharePublishProvider } from "./providers/ayrshare";
import { mockPublishProvider } from "./providers/mock";
import { PublishProviderError, type AccountDay, type AccountInsightsOptions, type PostInsights, type PublishAccount, type PublishProvider, type PublishProviderName, type PublishRequest, type PublishResult, type ResolvedPublishConfig } from "./types";

export * from "./types";

const REGISTRY: Record<PublishProviderName, PublishProvider> = { ayrshare: ayrsharePublishProvider, mock: mockPublishProvider };
const RETRY_DELAY_MS = 2_000;

/** The configured publishing provider, or null when publishing is off. */
export function resolvePublishConfig(): ResolvedPublishConfig | null {
  const choice = (process.env.PUBLISH_PROVIDER ?? "").trim().toLowerCase();
  if (choice === "none" || choice === "off") return null;
  if (choice === "mock") return { provider: "mock", apiKey: "" };
  if (choice && choice !== "ayrshare") return null;
  const apiKey = process.env.AYRSHARE_API_KEY?.trim();
  if (!apiKey) return null;
  return { provider: "ayrshare", apiKey, baseUrl: process.env.AYRSHARE_BASE_URL?.trim() || undefined };
}

/** For UI and logs: whether publishing is available, and through what. Never includes keys. */
export function describePublishConfig(): { enabled: boolean; provider: PublishProviderName | null } {
  const cfg = resolvePublishConfig();
  return { enabled: Boolean(cfg), provider: cfg?.provider ?? null };
}

/** Retries a server error or dropped connection once; a rejected post is never retried. */
async function withRetry<T>(cfg: ResolvedPublishConfig, run: (provider: PublishProvider) => Promise<T>): Promise<T> {
  const provider = REGISTRY[cfg.provider];
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await run(provider);
    } catch (err) {
      lastError = err;
      if (!(err instanceof PublishProviderError ? err.retryable : false)) break;
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(errorMessage(lastError));
}

export function publishPost(req: PublishRequest, account: PublishAccount = {}, cfg = resolvePublishConfig()): Promise<PublishResult> {
  if (!cfg) throw new PublishProviderError("Publishing is not set up (see PUBLISH_PROVIDER and AYRSHARE_API_KEY).", "ayrshare");
  return withRetry(cfg, (p) => p.publish(req, cfg, account));
}

export function fetchPostInsights(externalId: string, platform: Platform, account: PublishAccount = {}, cfg = resolvePublishConfig()): Promise<PostInsights | null> {
  if (!cfg) throw new PublishProviderError("Publishing is not set up.", "ayrshare");
  return withRetry(cfg, (p) => p.fetchInsights(externalId, platform, cfg, account));
}

/** The account's own daily numbers on a platform, or null when the provider has none or cannot say. */
export function fetchAccountInsights(platform: Platform, account: PublishAccount, opts: AccountInsightsOptions, cfg = resolvePublishConfig()): Promise<AccountDay[] | null> {
  if (!cfg) throw new PublishProviderError("Publishing is not set up.", "ayrshare");
  return withRetry(cfg, async (p) => (p.fetchAccountInsights ? p.fetchAccountInsights(platform, cfg, account, opts) : null));
}
