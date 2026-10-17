import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SourceReportView } from "@/components/admin/source-report";
import { getCurrentUser } from "@/lib/auth/session";
import { isTrendAdmin } from "@/lib/auth/trend-admin";
import { loadSourceReport } from "@/lib/trend-intel/report";

export const metadata: Metadata = { title: "Trend sources" };
export const dynamic = "force-dynamic";

export default async function TrendSourcesPage() {
  const user = await getCurrentUser();
  if (!isTrendAdmin(user)) notFound();
  const report = await loadSourceReport();
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Trend sources</h1>
        <p className="text-muted-foreground mt-1 max-w-3xl text-sm">
          Health, consistency, agreement and weights of every trend source. Alerts are suggestions; nothing is disabled automatically. Generated {new Date(report.generatedAt).toLocaleString()}.
        </p>
      </div>
      <SourceReportView report={report} />
    </div>
  );
}
