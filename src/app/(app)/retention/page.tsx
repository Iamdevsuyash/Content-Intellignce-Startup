import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { RetentionBoard } from "@/components/retention/retention-board";
import { requireWorkspace } from "@/lib/auth/session";
import { FEATURES } from "@/lib/features";
import { getRetentionStore } from "@/lib/retention";
import { describeWhatsAppConfig } from "@/lib/retention/providers";
import { buildDueList, COOLDOWN_HOURS } from "@/lib/retention/queue";

export const metadata: Metadata = { title: "Patient Follow-ups" };

export default async function RetentionPage() {
  if (!FEATURES.retention) notFound();
  const ctx = await requireWorkspace();
  const { workspace } = ctx;
  if (!workspace) throw new Error("Workspace missing");
  const lockedReason =
    ctx.mode === "demo" ? "Demo workspace — sign in to add your own patients" : ctx.role === "VIEWER" ? "Viewers can't change the patient list" : undefined;

  const store = await getRetentionStore(workspace.id, workspace.timezone);
  const now = new Date();
  const longestCooldown = Math.max(...Object.values(COOLDOWN_HOURS));
  const [contacts, history] = await Promise.all([store.listContacts(workspace.id), store.listOutreach(workspace.id, new Date(now.getTime() - longestCooldown * 3_600_000))]);
  const due = buildDueList(contacts, history, { now, timeZone: workspace.timezone, clinic: workspace.name });

  return (
    <>
      <PageHeader
        title="Patient Follow-ups"
        description="Who to message today — appointment reminders, follow-ups and check-in nudges — with the message written for you. You send it from your own WhatsApp."
      />
      <div className="mx-auto max-w-5xl">
        <RetentionBoard
          initialContacts={contacts}
          initialDue={due}
          clinic={workspace.name}
          timeZone={workspace.timezone}
          defaultLanguage={workspace.brand.language.toLowerCase().startsWith("hi") ? "hi" : "en"}
          lockedReason={lockedReason}
          apiProvider={describeWhatsAppConfig().provider}
        />
      </div>
    </>
  );
}
