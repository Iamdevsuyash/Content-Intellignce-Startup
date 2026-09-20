import type { Metadata } from "next";
import { AIProviderSettings } from "@/components/settings/ai-provider-settings";
import { AppearanceSettings } from "@/components/settings/appearance-settings";
import { DataSettings } from "@/components/settings/data-settings";
import { WorkspaceSettings } from "@/components/settings/workspace-settings";
import { PageHeader } from "@/components/shared/page-header";
import { getRepository } from "@/lib/data";
import { requireWorkspace } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { workspace } = await requireWorkspace();
  if (!workspace) throw new Error("Workspace missing");
  const repo = await getRepository();
  const [posts, metrics, trends, competitors] = await Promise.all([
    repo.listPosts(workspace.id),
    repo.listMetrics(workspace.id),
    repo.listTrends(workspace.id),
    repo.listCompetitors(workspace.id),
  ]);

  return (
    <>
      <PageHeader title="Settings" description="Workspace details, AI provider configuration, data and appearance." />
      <div className="mx-auto max-w-3xl space-y-6">
        <WorkspaceSettings workspace={workspace} />
        <AIProviderSettings />
        <DataSettings
          workspaceName={workspace.name}
          location={workspace.location}
          counts={{ posts: posts.length, days: metrics.length, trends: trends.length, competitors: competitors.length }}
          source={repo.kind}
        />
        <AppearanceSettings />
      </div>
    </>
  );
}
