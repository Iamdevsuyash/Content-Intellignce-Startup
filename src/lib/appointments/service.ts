/**
 * Appointments: the clinic's day at a glance and the cheapest fix for no-shows — a reminder the
 * front desk sends in one tap from its own WhatsApp. Pure helpers; routes do the I/O.
 */
import { z } from "zod";
import { APPOINTMENT_STATUSES, type Appointment, type Customer } from "@/lib/types";

export const appointmentSchema = z.object({
  customerId: z.string().min(1),
  startsAt: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Invalid date/time"),
  durationMin: z.number().int().min(5).max(480).default(15),
  service: z.string().trim().max(120).default(""),
  status: z.enum(APPOINTMENT_STATUSES).default("booked"),
  followUpOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  notes: z.string().trim().max(500).default(""),
});

export const appointmentPatchSchema = appointmentSchema.partial();

export interface AppointmentStats {
  today: number;
  upcoming7d: number;
  /** Share of past appointments in the last 30 days marked no-show (completed + no-show base). */
  noShowRate30d: number | null;
  /** Upcoming in the next 48 h without a reminder yet. */
  needReminder: number;
}

export interface FollowUpDue {
  customerId: string;
  customerName: string;
  dueOn: string;
  service: string;
  overdue: boolean;
}

const DAY = 86_400_000;

export function appointmentStats(list: Appointment[], now = new Date()): AppointmentStats {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const t = now.getTime();
  const active = list.filter((a) => a.status !== "cancelled");
  const past30 = active.filter((a) => {
    const at = Date.parse(a.startsAt);
    return at < t && at >= t - 30 * DAY && (a.status === "completed" || a.status === "no-show");
  });
  const noShows = past30.filter((a) => a.status === "no-show").length;
  return {
    today: active.filter((a) => {
      const at = Date.parse(a.startsAt);
      return at >= start.getTime() && at < start.getTime() + DAY;
    }).length,
    upcoming7d: active.filter((a) => {
      const at = Date.parse(a.startsAt);
      return at >= t && at < t + 7 * DAY;
    }).length,
    noShowRate30d: past30.length ? Math.round((noShows / past30.length) * 100) : null,
    needReminder: active.filter((a) => {
      const at = Date.parse(a.startsAt);
      return (a.status === "booked" || a.status === "confirmed") && at >= t && at < t + 2 * DAY && !a.remindedAt;
    }).length,
  };
}

/** Follow-ups due in the next 7 days (or overdue) for customers with no later booking. */
export function followUpsDue(list: Appointment[], customers: Customer[], now = new Date()): FollowUpDue[] {
  const today = now.toISOString().slice(0, 10);
  const horizon = new Date(now.getTime() + 7 * DAY).toISOString().slice(0, 10);
  const names = new Map(customers.map((c) => [c.id, c.name]));
  const out: FollowUpDue[] = [];
  for (const a of list) {
    if (!a.followUpOn || a.followUpOn > horizon || !names.has(a.customerId)) continue;
    const booked = list.some((b) => b.customerId === a.customerId && b.id !== a.id && b.startsAt.slice(0, 10) >= a.followUpOn! && b.status !== "cancelled");
    if (booked) continue;
    out.push({ customerId: a.customerId, customerName: names.get(a.customerId)!, dueOn: a.followUpOn, service: a.service, overdue: a.followUpOn < today });
  }
  return out.sort((x, y) => x.dueOn.localeCompare(y.dueOn));
}

export function reminderText(businessName: string, customer: Customer, a: Appointment, timeZone = "Asia/Kolkata") {
  const when = new Date(a.startsAt).toLocaleString("en-IN", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return `Namaste ${customer.name.split(" ")[0]}, this is a reminder of your ${a.service || "appointment"} at ${businessName} on ${when}. Reply 1 to confirm or 2 to reschedule. Thank you!`;
}

export function followUpText(businessName: string, customer: Customer, f: FollowUpDue) {
  return `Namaste ${customer.name.split(" ")[0]}, your ${f.service ? `${f.service} ` : ""}follow-up at ${businessName} is due${f.overdue ? "" : ` on ${f.dueOn}`}. Reply with a convenient day and time and we'll book it for you.`;
}

export function whatsappLink(phone: string, text: string) {
  const digits = phone.replace(/\D/g, "");
  const number = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
