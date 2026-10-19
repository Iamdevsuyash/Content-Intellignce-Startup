/**
 * Selects the WhatsApp Cloud client from the environment. Opt-in: nothing is sent unless
 * `WHATSAPP_MARKETING_PROVIDER` is `meta` (the real Cloud API) or `mock` (offline, sends nothing).
 * Unset = the module shows setup guidance and cannot connect or send.
 */
import "server-only";
import { createMetaCloudClient, DEFAULT_GRAPH_VERSION } from "./meta";
import { createMockCloudClient } from "./mock";
import type { CloudClient } from "./types";

export * from "./types";

type Env = Record<string, string | undefined>;
const clean = (v: string | undefined) => v?.trim() ?? "";

export interface MarketingConfig {
  provider: "meta" | "mock";
  /** Meta app credentials. The secret verifies webhook signatures; the verify token answers Meta's subscribe handshake. */
  appId: string;
  appSecret: string;
  webhookVerifyToken: string;
  graphVersion: string;
  graphBaseUrl?: string;
}

export function resolveMarketingConfig(env: Env = process.env): MarketingConfig | null {
  const choice = clean(env.WHATSAPP_MARKETING_PROVIDER).toLowerCase();
  if (choice !== "meta" && choice !== "mock") return null;
  return {
    provider: choice,
    appId: clean(env.META_APP_ID),
    // The mock signs and verifies its own webhooks with a fixed development secret when none is set.
    appSecret: clean(env.META_APP_SECRET) || (choice === "mock" ? "mock-app-secret" : ""),
    webhookVerifyToken: clean(env.META_WEBHOOK_VERIFY_TOKEN) || (choice === "mock" ? "mock-verify-token" : ""),
    graphVersion: clean(env.META_GRAPH_VERSION) || DEFAULT_GRAPH_VERSION,
    graphBaseUrl: clean(env.META_GRAPH_URL) || undefined,
  };
}

/** What the page may know: whether sending is possible and how. Never includes secrets. */
export function describeMarketingConfig(env: Env = process.env) {
  const cfg = resolveMarketingConfig(env);
  return {
    provider: cfg?.provider ?? null,
    webhookReady: Boolean(cfg && cfg.appSecret && cfg.webhookVerifyToken),
    embeddedSignupReady: Boolean(cfg && cfg.provider === "meta" && cfg.appId && cfg.appSecret),
  };
}

export function getCloudClient(cfg: MarketingConfig): CloudClient {
  return cfg.provider === "mock" ? createMockCloudClient() : createMetaCloudClient({ baseUrl: cfg.graphBaseUrl, version: cfg.graphVersion, appSecret: cfg.appSecret || undefined });
}
