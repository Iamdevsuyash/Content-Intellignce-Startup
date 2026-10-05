import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarView } from "@/components/calendar/calendar-view";
import { getRepository } from "@/lib/data";
import { requireWorkspace } from "@/lib/auth/session";
import { DEMO_TODAY } from "@/lib/demo/seed";
import Loading from "./loading";

export const metadata: Metadata = { title: "Content Calendar" };
export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const { workspace } = await requireWorkspace();
  if (!workspace) throw new Error("Workspace not found");
  const repo = await getRepository();
  const items = await repo.listCalendar(workspace.id);
  return (
    <Suspense fallback={<Loading />}>
      <CalendarView initialItems={items} today={DEMO_TODAY} platforms={workspace.platforms} workspaceId={workspace.id} />
    </Suspense>
  );
}
