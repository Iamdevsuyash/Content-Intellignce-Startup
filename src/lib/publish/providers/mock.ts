/**
 * Offline stand-in: "publishes" instantly to a fake URL and reports deterministic numbers (the
 * same post always gets the same ones). Used by tests, demos and for trying the flow without a
 * provider; it is never picked unless `PUBLISH_PROVIDER=mock`.
 */
import { createHash } from "node:crypto";
import type { PostInsights, PublishProvider, PublishRequest, PublishResult } from "../types";

const seed = (text: string) => createHash("sha256").update(text).digest().readUInt32BE(0);

export const mockPublishProvider: PublishProvider = {
  name: "mock",
  async publish(req: PublishRequest): Promise<PublishResult> {
    const id = `mock_${seed(req.idempotencyKey).toString(36)}`;
    return { externalId: id, permalink: `https://example.com/mock/${req.platform}/${id}`, status: req.scheduledFor ? "scheduled" : "published" };
  },
  async fetchInsights(externalId: string): Promise<PostInsights> {
    const n = seed(externalId);
    const views = 800 + (n % 4200);
    const reach = Math.round(views * (0.6 + ((n >> 8) % 30) / 100));
    return {
      views,
      reach,
      likes: Math.round(reach * (0.03 + ((n >> 4) % 6) / 100)),
      comments: Math.round(reach * 0.004),
      shares: Math.round(reach * (0.005 + ((n >> 12) % 4) / 1000)),
      saves: Math.round(reach * (0.01 + ((n >> 16) % 5) / 1000)),
      avgWatchSec: 4 + ((n >> 20) % 12),
      updatedAt: new Date().toISOString(),
    };
  },
};
