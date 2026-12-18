/**
 * The payments ledger for billing admins and the owner's Settings line: totals, CSV and wording. Pure
 * functions over payments already loaded, so the numbers shown in a review or a report are tested directly
 * (tests/billing-ledger.test.ts).
 */
import { PLANS, type PlanId } from "@/lib/plans";
import { csvCell } from "@/lib/usage/report";
import { subscriptionFrom, type SubscriptionOptions } from "./rules";
import { METHOD_LABEL, type Payment, type PaymentMethod, type Subscription } from "./types";

export type LedgerRow = Payment & { workspaceName: string };

export interface LedgerSummary {
  /** Approved payments, as recorded (GST included when it was charged). */
  receivedPaise: number;
  /** Approved payments whose payment date is in this calendar month (India). */
  receivedThisMonthPaise: number;
  approvedCount: number;
  pendingCount: number;
  pendingPaise: number;
  rejectedCount: number;
  /** Businesses whose paid period covers today. */
  payingNow: number;
  /** Businesses past their end date but still inside the grace days. */
  inGrace: number;
  /** Each paying business's current payment spread over its months, summed. */
  monthlyRecurringPaise: number;
}

export function istMonth(now: Date): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 7);
}

export function summarizeLedger(rows: Payment[], now: Date, opts: SubscriptionOptions): LedgerSummary {
  const approved = rows.filter((r) => r.status === "approved");
  const pending = rows.filter((r) => r.status === "pending");
  const month = istMonth(now);
  const byWorkspace = new Map<string, Payment[]>();
  for (const r of approved) byWorkspace.set(r.workspaceId, [...(byWorkspace.get(r.workspaceId) ?? []), r]);

  let payingNow = 0;
  let inGrace = 0;
  let monthlyRecurringPaise = 0;
  for (const list of byWorkspace.values()) {
    const sub = subscriptionFrom(list, now, opts);
    if (sub.status === "grace") inGrace++;
    if (sub.status !== "active") continue;
    payingNow++;
    const t = now.getTime();
    const covering = list
      .filter((p) => p.periodStart && p.periodEnd && Date.parse(p.periodStart) <= t && t < Date.parse(p.periodEnd))
      .sort((a, b) => Date.parse(b.periodStart!) - Date.parse(a.periodStart!))[0];
    if (covering) monthlyRecurringPaise += Math.round(covering.amountPaise / Math.max(1, covering.months));
  }

  return {
    receivedPaise: approved.reduce((a, r) => a + r.amountPaise, 0),
    receivedThisMonthPaise: approved.filter((r) => r.paidOn.slice(0, 7) === month).reduce((a, r) => a + r.amountPaise, 0),
    approvedCount: approved.length,
    pendingCount: pending.length,
    pendingPaise: pending.reduce((a, r) => a + r.amountPaise, 0),
    rejectedCount: rows.length - approved.length - pending.length,
    payingNow,
    inGrace,
    monthlyRecurringPaise,
  };
}

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

export const LEDGER_CSV_HEADER = [
  "Paid on",
  "Business",
  "Plan",
  "Months",
  "Amount (INR)",
  "How it was paid",
  "Reference (UTR / receipt)",
  "Paid by",
  "Status",
  "Period from",
  "Period to",
  "Decided on",
  "Note or reason",
  "Entered at",
];

export function ledgerCsv(rows: LedgerRow[]): string {
  const lines = [LEDGER_CSV_HEADER.map(csvCell).join(",")];
  for (const r of rows) {
    lines.push(
      [
        day(r.paidOn),
        r.workspaceName,
        PLANS[r.plan as PlanId]?.name ?? r.plan,
        r.months,
        r.amountPaise / 100,
        METHOD_LABEL[r.method as PaymentMethod] ?? r.method,
        r.reference,
        r.payerName,
        r.status === "approved" ? "Approved" : r.status === "rejected" ? "Rejected" : "Waiting",
        day(r.periodStart),
        day(r.periodEnd),
        day(r.reviewedAt),
        r.reviewNote,
        r.createdAt,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n") + "\n";
}

/** `2027-01-18T00:00:00.000Z` or `2027-01-18` -> `18 Jan 2027`. */
export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export interface SubscriptionNote {
  text: string;
  tone: "ok" | "warn" | "bad";
}

/** One plain line for the owner's Settings: where the plan stands. Null when the business has never paid. */
export function subscriptionNote(sub: Subscription): SubscriptionNote | null {
  if (sub.status === "none" || !sub.periodEnd) return null;
  const end = formatDay(sub.periodEnd);
  if (sub.status === "active") {
    if (!sub.renewalDue) return { text: `paid until ${end}`, tone: "ok" };
    return { text: sub.daysLeft <= 0 ? `ends today (${end}), please pay to renew` : `renews in ${sub.daysLeft} ${sub.daysLeft === 1 ? "day" : "days"} (${end}), please pay to renew`, tone: "warn" };
  }
  if (sub.status === "grace") return { text: `ended on ${end}, please pay to keep it`, tone: "warn" };
  return { text: `ended on ${end}`, tone: "bad" };
}
