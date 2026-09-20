import type { Metadata } from "next";
import { TrendsView } from "@/components/trends/trends-view";
import { getRepository } from "@/lib/data";
import { requireWorkspace } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Trend Discovery" };
export const dynamic = "force-dynamic";

export default async function TrendsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { workspace } = await requireWorkspace();
  const repo = await getRepository();
  const [trends, params] = await Promise.all([repo.listTrends(workspace!.id), searchParams]);
  const trendParam = typeof params.trend === "string" ? params.trend : undefined;
  return <TrendsView trends={trends} industryLabel={workspace?.industry ?? "healthcare-dental"} initialTrendId={trendParam} />;
}
