/**
 * Publishing contracts. Sitare decides what is posted, where and when; a provider only carries it
 * to a platform and reports back the numbers. Swapping an aggregator (Ayrshare today) for direct
 * Meta or YouTube integrations changes nothing upstream.
 */
import type { Platform } from "@/lib/types";

export type PublishProviderName = "ayrshare" | "mock";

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

export interface ResolvedPublishConfig {
  provider: PublishProviderName;
  apiKey: string;
  baseUrl?: string;
}

/** Per-workspace credentials the provider acts with (for Ayrshare: the workspace's Profile Key). */
export interface PublishAccount {
  profileKey?: string;
}

export interface PublishProvider {
  readonly name: PublishProviderName;
  publish(req: PublishRequest, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PublishResult>;
  /** The post's numbers, or null while the platform has none yet. */
  fetchInsights(externalId: string, platform: Platform, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PostInsights | null>;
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
