import type { Metadata } from "next";
import { AccountSettings } from "@/components/settings/account-settings";
import { AIProviderSettings } from "@/components/settings/ai-provider-settings";
import { AppearanceSettings } from "@/components/settings/appearance-settings";
import { DataSettings } from "@/components/settings/data-settings";
import { DetailsSettings } from "@/components/settings/details-settings";
import { ConnectionsSettings } from "@/components/settings/connections-settings";
import { CompletenessCard, SettingsLayout, SettingsPane, type SettingsSection } from "@/components/settings/settings-layout";
import { WorkspaceSettings } from "@/components/settings/workspace-settings";
import { PageHeader } from "@/components/shared/page-header";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { requireWorkspace } from "@/lib/auth/session";
import { getT } from "@/lib/i18n/server";
import { profileGaps } from "@/lib/theme/identity";
import { getVertical } from "@/lib/verticals";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const ctx = await requireWorkspace();
  const { workspace } = ctx;
  if (!workspace) throw new Error("Workspace missing");
  const lockedReason =
    ctx.mode === "demo" ? "Demo workspace — sign in to edit" : ctx.role !== "OWNER" ? "Only owners can edit" : undefined;
  const repo = await getRepository();
  const { t } = await getT();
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

  const gaps = profileGaps(workspace);
  const total = 4 + (getVertical(workspace.industry).honorific ? 1 : 0);
  const sections: SettingsSection[] = ["profile", "brand", "contact", ...(FEATURES.publishing ? (["publishing"] as const) : []), "account", "advanced"];

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t("nav.settings")} description={t("settings.description")} />
      <SettingsLayout sections={sections} top={<CompletenessCard done={Math.max(total - gaps.length, 0)} total={total} gaps={gaps} />}>
        {/* Profile and Brand are two pages of one form, so they live inside WorkspaceSettings. */}
        <WorkspaceSettings workspace={workspace} logos={logos} lockedReason={lockedReason} />
        <SettingsPane id="contact">
          <DetailsSettings workspace={workspace} lockedReason={lockedReason} />
        </SettingsPane>
        {FEATURES.publishing && (
          <SettingsPane id="publishing">
            <ConnectionsSettings lockedReason={lockedReason} />
          </SettingsPane>
        )}
        <SettingsPane id="account">
          <AccountSettings name={ctx.user?.fullName ?? ""} email={ctx.user?.email ?? ""} role={ctx.mode === "demo" ? null : ctx.role} />
        </SettingsPane>
        <SettingsPane id="advanced" className="space-y-6">
          <p className="rounded-2xl bg-muted/60 px-5 py-4 text-sm leading-relaxed text-muted-foreground">{t("settings.advanced.note")}</p>
          <AIProviderSettings lockedReason={lockedReason} />
          <DataSettings
            workspaceName={workspace.name}
            location={workspace.location}
            counts={{ posts: posts.length, days: metrics.length, trends: trends.length, competitors: competitors.length }}
            source={repo.kind}
          />
          <AppearanceSettings />
        </SettingsPane>
      </SettingsLayout>
    </div>
  );
}
