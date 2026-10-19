import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EditorStudio } from "@/components/editor/editor-studio";
import { PageHeader } from "@/components/shared/page-header";
import { requireWorkspace } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("editor.title") };
}

export default async function EditorPage() {
  if (!FEATURES.videoEditor) notFound();
  const ctx = await requireWorkspace();
  const { workspace } = ctx;
  if (!workspace) throw new Error("Workspace missing");
  const { t } = await getT();
  const lockedReason = ctx.mode === "demo" ? t("editor.lockedDemo") : ctx.role === "VIEWER" ? t("editor.lockedViewer") : undefined;

  const repo = await getRepository();
  // Videos and photos only: logos and generated posts are not footage.
  const assets = (await repo.listAssets(workspace.id)).filter((a) => a.type === "video" || (a.mimeType.startsWith("image/") && a.type !== "logo"));

  return (
    <>
      <PageHeader title={t("editor.title")} description={t("editor.description")} />
      <EditorStudio assets={assets} lockedReason={lockedReason} />
    </>
  );
}
