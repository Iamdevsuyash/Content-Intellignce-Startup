/**
 * Publishing contracts. Sitare decides what is posted, where and when; a provider only carries it
 * to a platform and reports back the numbers. Swapping an aggregator (Ayrshare today) for direct
 * Meta or YouTube integrations changes nothing upstream.
 */
import type { Platform } from "@/lib/types";

/**
 * `ayrshare` (aggregator, default) and `mock` (offline); `meta` (Instagram Graph API), `youtube`
 * (YouTube Data API) and `direct` (both, routed by platform) post straight to the platforms.
 */
export type PublishProviderName = "ayrshare" | "mock" | "meta" | "youtube" | "direct";

/** The providers that act with the workspace's own OAuth tokens rather than an API key. */
export const DIRECT_PROVIDERS: readonly PublishProviderName[] = ["meta", "youtube", "direct"];
export const isDirectProvider = (name: string): boolean => (DIRECT_PROVIDERS as readonly string[]).includes(name);

/** Credentials of the app registered with Meta (Instagram API with Instagram Login). */
export interface MetaAppConfig {
  appId: string;
  appSecret: string;
  /** Graph API version, e.g. `v23.0`. */
  graphVersion: string;
}

/** Credentials of the Google Cloud OAuth client used for YouTube. */
export interface GoogleAppConfig {
  clientId: string;
  clientSecret: string;
}

export interface PublishRequest {
  platform: Platform;
  /** The caption with its hashtags, ready to post. */
  caption: string;
  /** Where the platform downloads the file from: a public HTTPS URL. */
  mediaUrl: string;
  isVideo: boolean;
  /** YouTube needs a title. */
  title?: string;
  /** ISO time in the future; absent = publish now. */
  scheduledFor?: string;
  /** The same key never posts twice, so a retry after a dropped connection cannot duplicate a post. */
  idempotencyKey: string;
}

export interface PublishResult {
  /** The provider's id for the post: what insights are fetched by. */
  externalId: string;
  permalink: string | null;
  status: "published" | "scheduled";
}

/** What a platform reports about a post. Null where the platform does not say. */
export interface PostInsights {
  views: number | null;
  reach: number | null;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  /** Average time watched per view, seconds. */
  avgWatchSec: number | null;
  /** When the provider last refreshed these numbers. */
  updatedAt: string;
}

/** One day of an account's numbers on one platform. Null where the platform does not say. Dates are UTC (`YYYY-MM-DD`). */
export interface AccountDay {
  date: string;
  reach: number | null;
  impressions: number | null;
  /** Likes, comments, shares and saves together. */
  engagement: number | null;
  /** Followers at the end of that day. */
  followers: number | null;
  profileVisits: number | null;
}

export interface AccountInsightsOptions {
  /** How many days back (including today) are wanted. A provider may return fewer; it never has to pad. */
  days: number;
  /** Today in UTC (`YYYY-MM-DD`), the last day asked for. */
  today: string;
}

export interface ResolvedPublishConfig {
  provider: PublishProviderName;
  apiKey: string;
  baseUrl?: string;
  /** Direct providers only: the platform apps the workspace's OAuth tokens belong to. */
  meta?: MetaAppConfig;
  google?: GoogleAppConfig;
}

/** Per-workspace credentials the provider acts with (for Ayrshare: the workspace's Profile Key). */
export interface PublishAccount {
  /**
   * The workspace's decrypted connection secret. Ayrshare: the Profile Key. Direct providers: a
   * JSON document of OAuth tokens (see `credentials.ts`).
   */
  profileKey?: string;
  /**
   * Direct providers call this with the updated secret after refreshing a token, so the caller can
   * store it (encrypted) again. Absent = the refreshed token lives for this call only.
   */
  onCredentialsChanged?: (secret: string) => Promise<void>;
}

export interface PublishProvider {
  readonly name: PublishProviderName;
  publish(req: PublishRequest, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PublishResult>;
  /** The post's numbers, or null while the platform has none yet. */
  fetchInsights(externalId: string, platform: Platform, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PostInsights | null>;
  /**
   * The account's own numbers per day on a platform, for the daily snapshots. As many days (up to
   * `opts.days`, ending today) as the provider has: a provider that can only say how the account is
   * right now returns just today. Null when the account has none (not linked, not supported).
   * Optional: a provider without it is skipped by the snapshot job.
   */
  fetchAccountInsights?(platform: Platform, cfg: ResolvedPublishConfig, account: PublishAccount, opts: AccountInsightsOptions): Promise<AccountDay[] | null>;
}

export class PublishProviderError extends Error {
  constructor(
    message: string,
    readonly provider: PublishProviderName,
    readonly status?: number,
    /** Worth trying again later (a server error or a dropped connection), as opposed to a rejected post. */
    readonly retryable = false,
  ) {
    super(message);
    this.name = "PublishProviderError";
  }
}
