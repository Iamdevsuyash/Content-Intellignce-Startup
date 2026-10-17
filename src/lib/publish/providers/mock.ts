/**
 * Offline stand-in: "publishes" instantly to a fake URL and reports deterministic numbers (the
 * same post always gets the same ones). Used by tests, demos and for trying the flow without a
 * provider; it is never picked unless `PUBLISH_PROVIDER=mock`.
 */
import { createHash } from "node:crypto";
import type { AccountDay, AccountInsightsOptions, PostInsights, PublishAccount, PublishProvider, PublishRequest, PublishResult } from "../types";

const seed = (text: string) => createHash("sha256").update(text).digest().readUInt32BE(0);
/** Like a real platform, the mock only has so much account history. */
export const MOCK_ACCOUNT_HISTORY_DAYS = 60;
const DAY_MS = 24 * 3600_000;

export const mockPublishProvider: PublishProvider = {
  name: "mock",
  async publish(req: PublishRequest): Promise<PublishResult> {
    const id = `mock_${seed(req.idempotencyKey).toString(36)}`;
    return { externalId: id, permalink: `https://example.com/mock/${req.platform}/${id}`, status: req.scheduledFor ? "scheduled" : "published" };
  },
  async fetchInsights(externalId: string): Promise<PostInsights> {
    const n = seed(externalId);
    const views = 800 + (n % 4200);
    const reach = Math.round(views * (0.6 + ((n >>> 8) % 30) / 100));
    return {
      views,
      reach,
      likes: Math.round(reach * (0.03 + ((n >>> 4) % 6) / 100)),
      comments: Math.round(reach * 0.004),
      shares: Math.round(reach * (0.005 + ((n >>> 12) % 4) / 1000)),
      saves: Math.round(reach * (0.01 + ((n >>> 16) % 5) / 1000)),
      avgWatchSec: 4 + ((n >>> 20) % 12),
      updatedAt: new Date().toISOString(),
    };
  },
  /** Deterministic per account, platform and date: asking twice gives the same numbers, so a re-run is idempotent. */
  async fetchAccountInsights(platform: string, _cfg: unknown, account: PublishAccount, opts: AccountInsightsOptions): Promise<AccountDay[]> {
    const base = 4000 + (seed(`${platform}:${account.profileKey ?? ""}`) % 2000);
    const end = Date.parse(`${opts.today}T00:00:00Z`);
    const days: AccountDay[] = [];
    for (let back = Math.min(opts.days, MOCK_ACCOUNT_HISTORY_DAYS) - 1; back >= 0; back--) {
      const t = end - back * DAY_MS;
      const date = new Date(t).toISOString().slice(0, 10);
      const n = seed(`${platform}:${account.profileKey ?? ""}:${date}`);
      const reach = 300 + (n % 900);
      days.push({
        date,
        reach,
        impressions: Math.round(reach * (1.2 + ((n >>> 8) % 30) / 100)),
        engagement: Math.round(reach * (0.04 + ((n >>> 4) % 5) / 100)),
        followers: base + Math.round(t / DAY_MS - 20_000) * 2,
        profileVisits: 20 + ((n >>> 12) % 60),
      });
    }
    return days;
  },
};
