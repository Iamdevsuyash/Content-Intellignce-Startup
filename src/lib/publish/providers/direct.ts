/**
 * `PUBLISH_PROVIDER=direct`: Instagram through the Graph API and YouTube through the Data API, one
 * adapter chosen by the post's platform. Both read their tokens from the same per-workspace
 * connection document, so a business connects each account once and `direct` serves both.
 */
import type { Platform } from "@/lib/types";
import { PublishProviderError, type PostInsights, type PublishAccount, type PublishProvider, type PublishRequest, type PublishResult, type ResolvedPublishConfig } from "../types";
import { metaPublishProvider } from "./meta";
import { youtubePublishProvider } from "./youtube";

function adapterFor(platform: Platform): PublishProvider {
  if (platform === "instagram") return metaPublishProvider;
  if (platform === "youtube") return youtubePublishProvider;
  throw new PublishProviderError(`Direct publishing supports Instagram and YouTube, not ${platform}. Use Ayrshare for ${platform}.`, "direct");
}

export const directPublishProvider: PublishProvider = {
  name: "direct",
  publish: (req: PublishRequest, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PublishResult> => adapterFor(req.platform).publish(req, cfg, account),
  fetchInsights: (externalId: string, platform: Platform, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PostInsights | null> => adapterFor(platform).fetchInsights(externalId, platform, cfg, account),
};
