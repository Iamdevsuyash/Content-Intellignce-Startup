import type { Metadata } from "next";
import { TrendsView } from "@/components/trends/trends-view";
import { getRepository } from "@/lib/data";
import { requireWorkspace } from "@/lib/auth/session";
import { ConfirmAreaBanner } from "@/components/location/confirm-area-banner";
import { initialLocationFor } from "@/lib/trend-intel/picker-value";
import { FEATURES } from "@/lib/features";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Trend Discovery" };
export const dynamic = "force-dynamic";

export default async function TrendsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!FEATURES.trends) notFound();
  const { workspace, mode, role } = await requireWorkspace();
  const repo = await getRepository();
  const [trends, params] = await Promise.all([repo.listTrends(workspace!.id), searchParams]);
  const trendParam = typeof params.trend === "string" ? params.trend : undefined;
  const area = workspace ? await initialLocationFor(workspace) : null;
  const canEdit = mode !== "demo" && role !== "VIEWER";
  return (
    <>
      {area && !area.confirmed && <ConfirmAreaBanner initial={area.value} canEdit={canEdit} />}
      <TrendsView trends={trends} industryLabel={workspace?.industry ?? "healthcare-dental"} initialTrendId={trendParam} />
    </>
  );
}
