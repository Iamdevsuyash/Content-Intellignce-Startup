import "server-only";
import { getRepository } from "@/lib/data";
import type { Trend, TrendBrief } from "@/lib/types";
import { mergeEvents, solemnNames } from "./events";

/**
 * The trend a Content Idea came from, as the generation stages see it. Built from the
 * workspace's own Trend row, never from what the browser sends, and only while the trend is live.
 */
export async function loadTrendBrief(workspaceId: string, trendId: string, now = new Date()): Promise<TrendBrief | null> {
  const repo = await getRepository();
  const trend = (await repo.listTrends(workspaceId)).find((t) => t.id === trendId);
  if (!trend || (trend.expiresAt && Date.parse(trend.expiresAt) <= now.getTime())) return null;
  const solemn = solemnNames(mergeEvents(await repo.listLocalEvents().catch(() => [])));
  return toTrendBrief(trend, solemn);
}

export function toTrendBrief(trend: Pick<Trend, "id" | "name" | "description" | "relatedHashtags"> & Partial<Pick<Trend, "type">>, solemn: ReadonlySet<string>): TrendBrief {
  const text = `${trend.name} ${trend.description}`.toLowerCase();
  return {
    id: trend.id,
    name: trend.name,
    angle: trend.description,
    hashtags: trend.relatedHashtags.slice(0, 5),
    solemn: [...solemn].some((n) => text.includes(n)),
    ...(trend.type ? { kind: trend.type } : {}),
  };
}
