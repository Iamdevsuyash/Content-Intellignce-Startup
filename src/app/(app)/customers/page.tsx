import type { Metadata } from "next";
import { CustomersView } from "@/components/customers/customers-view";
import { PageHeader } from "@/components/shared/page-header";
import { requireWorkspace } from "@/lib/auth/session";
import { isRegulatedHealth } from "@/lib/coworker/playbooks";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ tip?: string }> }) {
  const { workspace } = await requireWorkspace();
  if (!workspace) throw new Error("Workspace missing");
  const { tip } = await searchParams;
  const healthcare = isRegulatedHealth(workspace.industry);

  return (
    <>
      <PageHeader
        title={healthcare ? "Patients" : "Customers"}
        description={
          healthcare
            ? "Send prescriptions, care tips and reminders straight to each patient's private page, where your assistant answers their questions."
            : "Send tips, reminders and updates to each customer's private page, where your assistant answers their questions."
        }
      />
      <CustomersView healthcare={healthcare} businessName={workspace.name} initialTip={tip} />
    </>
  );
}
