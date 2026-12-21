/**
 * Billing settings, all from the environment (see docs/guides/BILLING.md and .env.example).
 * Nothing about the payee is hard-coded: the UPI id, name and QR image belong to whoever deploys Sitare.
 */
export interface BillingConfig {
  /** Payee UPI id (VPA), e.g. sitare@okhdfcbank. Shown as text and used for the pay-by-app link. */
  upiId: string;
  payeeName: string;
  /** Path of the QR image under /public (e.g. /billing/upi-qr.png), or an https URL. Empty when none. */
  qrImage: string;
  /** GST added on top of list prices, in percent; 0 when prices are charged as listed. */
  gstPercent: number;
  graceDays: number;
  reminderDays: number;
  /** Emails (lower case) of the people who approve payments. Empty means nobody can. */
  admins: string[];
  /** Payments can be taken: there is somewhere to pay (a UPI id or a QR image) and someone to approve them. */
  ready: boolean;
}

type Env = Record<string, string | undefined>;

function intIn(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? Math.floor(n) : fallback;
}

/** Only same-site paths or https URLs, so a typo cannot inject a script or another scheme into the page. */
function safeImage(value: string | undefined): string {
  const v = (value ?? "").trim();
  if (/^\/(?!\/)[A-Za-z0-9/_.-]+$/.test(v) && !v.includes("..")) return v;
  if (/^https:\/\/[^\s"'<>]+$/.test(v)) return v;
  return "";
}

export function emailList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function billingConfig(env: Env = process.env): BillingConfig {
  const upiId = (env.BILLING_UPI_ID ?? "").trim();
  const qrImage = safeImage(env.BILLING_UPI_QR_IMAGE);
  const admins = emailList(env.BILLING_ADMIN_EMAILS);
  return {
    upiId,
    payeeName: (env.BILLING_PAYEE_NAME ?? "").trim() || "Sitare",
    qrImage,
    gstPercent: intIn(env.BILLING_GST_PERCENT, 0, 0, 28),
    graceDays: intIn(env.BILLING_GRACE_DAYS, 3, 0, 30),
    reminderDays: intIn(env.BILLING_REMINDER_DAYS, 5, 0, 30),
    admins,
    ready: Boolean(upiId || qrImage) && admins.length > 0,
  };
}

export function isBillingAdmin(user: { email: string } | null, admins: string[] = billingConfig().admins): boolean {
  return Boolean(user?.email) && admins.includes(user!.email.trim().toLowerCase());
}
