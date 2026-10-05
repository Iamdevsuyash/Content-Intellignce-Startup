import type { Metadata } from "next";
import { AppointmentsView } from "@/components/appointments/appointments-view";
import { PageHeader } from "@/components/shared/page-header";
import { requireWorkspace } from "@/lib/auth/session";
import { segmentOf } from "@/lib/plans";

export const metadata: Metadata = { title: "Appointments" };

export default async function AppointmentsPage() {
  const { workspace } = await requireWorkspace();
  const clinic = segmentOf(workspace!.industry) === "clinic";
  return (
    <>
      <PageHeader
        title="Appointments"
        description={`Today's ${clinic ? "patients" : "bookings"}, one-tap WhatsApp reminders that cut no-shows, and follow-ups that are due.`}
      />
      <AppointmentsView businessName={workspace!.name} clinic={clinic} />
    </>
  );
}
