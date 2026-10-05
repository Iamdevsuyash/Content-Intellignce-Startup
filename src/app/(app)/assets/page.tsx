import type { Metadata } from "next";
import { AssetLibrary } from "@/components/assets/asset-library";
import { PageHeader } from "@/components/shared/page-header";
import { requireWorkspace } from "@/lib/auth/session";
import { demoWritesAllowed } from "@/lib/api";
import { getRepository } from "@/lib/data";

export const metadata: Metadata = { title: "Brand Assets" };

export default async function AssetsPage() {
  const ctx = await requireWorkspace();
  const { workspace } = ctx;
  if (!workspace) throw new Error("Workspace missing");
  const lockedReason =
    ctx.mode === "demo"
      ? (await demoWritesAllowed())
        ? undefined
        : "Demo workspace — sign in to upload assets"
      : ctx.role === "VIEWER" ? "Viewers can't change assets" : undefined;
  const repo = await getRepository();
  const assets = await repo.listAssets(workspace.id);

  return (
    <>
      <PageHeader
        title="Brand Assets"
        description="Your logo and real photos of your business, products and team. Sitare uses them in generated posts before falling back to AI imagery."
      />
      <div className="mx-auto max-w-5xl">
        <AssetLibrary initialAssets={assets} lockedReason={lockedReason} />
      </div>
    </>
  );
}
