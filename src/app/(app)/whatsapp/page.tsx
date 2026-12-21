import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { WhatsappBoard } from "@/components/whatsapp/whatsapp-board";
import { requireWorkspace } from "@/lib/auth/session";
import { FEATURES } from "@/lib/features";
import { getT } from "@/lib/i18n/server";
import { getWaStore } from "@/lib/whatsapp";
import { loadOverview } from "@/lib/whatsapp/overview";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nav.whatsapp") };
}

export default async function WhatsappPage() {
  if (!FEATURES.whatsappMarketing) notFound();
  const ctx = await requireWorkspace();
  const { workspace } = ctx;
  if (!workspace) throw new Error("Workspace missing");
  const { t } = await getT();
  const lockedReason = ctx.mode === "demo" ? "Demo workspace: sign in to run your own WhatsApp campaigns" : ctx.role === "VIEWER" ? "Viewers can look at campaigns but not change them" : undefined;
  const overview = await loadOverview(await getWaStore(workspace.id), workspace.id);

  return (
    <>
      <PageHeader title={t("nav.whatsapp")} description={t("nav.descWhatsapp")} />
      <div className="mx-auto max-w-5xl">
        <WhatsappBoard initial={overview} timeZone={workspace.timezone} lockedReason={lockedReason} inbox={FEATURES.whatsappInbox} />
      </div>
    </>
  );
}
