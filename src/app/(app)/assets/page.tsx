import type { Metadata } from "next";
import { AssetLibrary } from "@/components/assets/asset-library";
import { PageHeader } from "@/components/shared/page-header";
import { requireWorkspace } from "@/lib/auth/session";
import { demoWritesAllowed } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nav.assets") };
}

export default async function AssetsPage() {
  const ctx = await requireWorkspace();
  const { workspace } = ctx;
  if (!workspace) throw new Error("Workspace missing");
  const { t } = await getT();
  const lockedReason =
    ctx.mode === "demo"
      ? (await demoWritesAllowed())
        ? undefined
        : t("assets.lockedDemo")
      : ctx.role === "VIEWER" ? t("assets.lockedViewer") : undefined;
  const repo = await getRepository();
  const assets = await repo.listAssets(workspace.id);

  return (
    <>
      <PageHeader title={t("nav.assets")} description={t("assets.description")} />
      <div className="mx-auto max-w-5xl">
        <AssetLibrary initialAssets={assets} lockedReason={lockedReason} />
      </div>
    </>
  );
}
