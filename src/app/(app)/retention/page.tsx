import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { RetentionBoard } from "@/components/retention/retention-board";
import { requireWorkspace } from "@/lib/auth/session";
import { FEATURES } from "@/lib/features";
import { getT } from "@/lib/i18n/server";
import { getRetentionStore } from "@/lib/retention";
import { describeWhatsAppConfig } from "@/lib/retention/providers";
import { buildDueList, COOLDOWN_HOURS } from "@/lib/retention/queue";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nav.retention") };
}

export default async function RetentionPage() {
  if (!FEATURES.retention) notFound();
  const ctx = await requireWorkspace();
  const { workspace } = ctx;
  if (!workspace) throw new Error("Workspace missing");
  const { t } = await getT();
  const lockedReason = ctx.mode === "demo" ? t("retention.lockedDemo") : ctx.role === "VIEWER" ? t("retention.lockedViewer") : undefined;

  const store = await getRetentionStore(workspace.id, workspace.timezone);
  const now = new Date();
  const longestCooldown = Math.max(...Object.values(COOLDOWN_HOURS));
  const [contacts, history] = await Promise.all([store.listContacts(workspace.id), store.listOutreach(workspace.id, new Date(now.getTime() - longestCooldown * 3_600_000))]);
  const reviewUrl = workspace.details.contact.reviewUrl;
  const due = buildDueList(contacts, history, { now, timeZone: workspace.timezone, clinic: workspace.name, reviewUrl });

  return (
    <>
      <PageHeader title={t("nav.retention")} description={t("retention.description")} />
      <div className="mx-auto max-w-5xl">
        <RetentionBoard
          initialContacts={contacts}
          initialDue={due}
          clinic={workspace.name}
          reviewUrl={reviewUrl}
          timeZone={workspace.timezone}
          defaultLanguage={workspace.brand.language.toLowerCase().startsWith("hi") ? "hi" : "en"}
          lockedReason={lockedReason}
          apiProvider={describeWhatsAppConfig().provider}
        />
      </div>
    </>
  );
}
