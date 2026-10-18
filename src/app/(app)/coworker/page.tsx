import type { Metadata } from "next";
import { CoworkerView } from "@/components/coworker/coworker-view";
import { PageHeader } from "@/components/shared/page-header";
import { requireWorkspace } from "@/lib/auth/session";
import { COWORKER_SUGGESTIONS } from "@/lib/coworker/service";

export const metadata: Metadata = { title: "Business Co-worker" };

export default async function CoworkerPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { workspace } = await requireWorkspace();
  if (!workspace) throw new Error("Workspace missing");
  const { welcome } = await searchParams;

  return (
    <>
      <PageHeader
        title="Business Co-worker"
        description={`Your AI partner for ${workspace.name}: trends in your field, products worth stocking, how to stay ahead of local competitors, and a plan for the week.`}
      />
      <CoworkerView businessName={workspace.name} welcome={welcome === "1"} suggestions={COWORKER_SUGGESTIONS} />
    </>
  );
}
