import type { Metadata } from "next";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { deriveActions, deriveInsights } from "@/lib/analytics/aggregate";
import { getRepository } from "@/lib/data";
import { requireWorkspace } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Overview" };

export default async function DashboardPage() {
  const { workspace } = await requireWorkspace();
  const repo = await getRepository();
  const [posts, metrics, trends] = await Promise.all([
    repo.listPosts(workspace!.id),
    repo.listMetrics(workspace!.id),
    repo.listTrends(workspace!.id),
  ]);

  const initialInsights = deriveInsights(posts, metrics, trends);
  const initialActions = deriveActions(posts, trends);

  return (
    <DashboardView
      workspaceName={workspace?.name ?? "Workspace"}
      posts={posts}
      metrics={metrics}
      initialInsights={initialInsights}
      initialActions={initialActions}
    />
  );
}
