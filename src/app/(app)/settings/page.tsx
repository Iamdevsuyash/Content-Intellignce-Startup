import type { Metadata } from "next";
import { AIProviderSettings } from "@/components/settings/ai-provider-settings";
import { AppearanceSettings } from "@/components/settings/appearance-settings";
import { DataSettings } from "@/components/settings/data-settings";
import { DetailsSettings } from "@/components/settings/details-settings";
import { ConnectionsSettings } from "@/components/settings/connections-settings";
import { WorkspaceSettings } from "@/components/settings/workspace-settings";
import { PageHeader } from "@/components/shared/page-header";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { requireWorkspace } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const ctx = await requireWorkspace();
  const { workspace } = ctx;
  if (!workspace) throw new Error("Workspace missing");
  const lockedReason =
    ctx.mode === "demo" ? "Demo workspace — sign in to edit" : ctx.role !== "OWNER" ? "Only owners can edit" : undefined;
  const repo = await getRepository();
  const [posts, metrics, trends, competitors, logoAssets, currentLogo] = await Promise.all([
    repo.listPosts(workspace.id),
    repo.listMetrics(workspace.id),
    repo.listTrends(workspace.id),
    repo.listCompetitors(workspace.id),
    repo.listAssets(workspace.id, { type: "logo" }),
    workspace.brand.logoAssetId ? repo.getAsset(workspace.id, workspace.brand.logoAssetId) : null,
  ]);
  // Keep the current logo selectable even if its asset type was later changed.
  const logos = currentLogo && !logoAssets.some((a) => a.id === currentLogo.id) ? [currentLogo, ...logoAssets] : logoAssets;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Settings" description="Workspace details, AI provider configuration, data and appearance." />
      <div className="space-y-8">
        <WorkspaceSettings workspace={workspace} logos={logos} lockedReason={lockedReason} />
        <DetailsSettings workspace={workspace} lockedReason={lockedReason} />
        {FEATURES.publishing && <ConnectionsSettings lockedReason={lockedReason} />}
        <AIProviderSettings lockedReason={lockedReason} />
        <DataSettings
          workspaceName={workspace.name}
          location={workspace.location}
          counts={{ posts: posts.length, days: metrics.length, trends: trends.length, competitors: competitors.length }}
          source={repo.kind}
        />
        <AppearanceSettings />
      </div>
    </div>
  );
}
