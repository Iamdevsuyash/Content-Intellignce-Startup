import { NextResponse } from "next/server";
import { getRepository } from "@/lib/data";
import { ledgerCsv } from "@/lib/billing/ledger";
import { billingDeps, billingFail, requireBillingAdmin } from "@/lib/billing/server";
import { toPublicPayment } from "@/lib/billing/service";

export const dynamic = "force-dynamic";

/** Billing admins: every payment, any status, newest first, as CSV (the same rows as /billing-admin/payments). */
export async function GET() {
  try {
    await requireBillingAdmin();
    const { store } = await billingDeps();
    const rows = await store.listAllPayments(5000);
    const names = new Map((await (await getRepository()).listAllWorkspaces()).map((w) => [w.id, w.name]));
    const csv = ledgerCsv(rows.map((r) => ({ ...toPublicPayment(r), workspaceName: names.get(r.workspaceId) ?? "(deleted)" })));
    return new NextResponse(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="sitare-payments-${new Date().toISOString().slice(0, 10)}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    return billingFail(err);
  }
}
