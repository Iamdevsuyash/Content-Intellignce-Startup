import type { Metadata } from "next";
import { AIProviderSettings } from "@/components/settings/ai-provider-settings";
import { AppearanceSettings } from "@/components/settings/appearance-settings";
import { DataSettings } from "@/components/settings/data-settings";
import { DetailsSettings } from "@/components/settings/details-settings";
import { ConnectionsSettings } from "@/components/settings/connections-settings";
import { WorkspaceSettings } from "@/components/settings/workspace-settings";
import { LocationSettings } from "@/components/location/location-settings";
import { initialLocationFor } from "@/lib/trends/location/picker-value";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { normalizePlan, PLANS } from "@/lib/plans";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { requireWorkspace } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Settings" };
/** Saving the post language or place re-matches trends after the response (see `after()` in the action). */
export const maxDuration = 120;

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
  const area = await initialLocationFor(workspace);
  const logos = currentLogo && !logoAssets.some((a) => a.id === currentLogo.id) ? [currentLogo, ...logoAssets] : logoAssets;

  return (
    <>
      <PageHeader title="Settings" description="Workspace details, AI provider configuration, data and appearance." />
      {FEATURES.plans && (
        <Link href="/plan" className="hover:bg-muted mb-6 flex items-center justify-between rounded-lg border px-4 py-3 text-sm">
          <span>
            Plan: <span className="font-medium">{PLANS[normalizePlan(workspace.plan)].name}</span>
          </span>
          <span className="text-primary">Compare plans →</span>
        </Link>
      )}
      <div className="mx-auto max-w-3xl space-y-6">
        <WorkspaceSettings workspace={workspace} logos={logos} lockedReason={lockedReason} />
        <DetailsSettings workspace={workspace} lockedReason={lockedReason} />
        <LocationSettings initial={area.value} confirmed={area.confirmed} guessedFrom={area.guessedFrom} lockedReason={lockedReason} />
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
    </>
  );
}
