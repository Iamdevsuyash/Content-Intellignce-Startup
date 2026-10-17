/**
 * Who may open the trend reliability report. There is no platform-admin role in the app, so this is
 * an allowlist: `TREND_ADMIN_EMAILS=a@x.com,b@y.com`. With no allowlist, any signed-in user may
 * open it outside production (local development) and nobody in production.
 */
export function isTrendAdmin(user: { email?: string | null } | null, env: Record<string, string | undefined> = process.env): boolean {
  if (!user?.email) return false;
  const allow = (env.TREND_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (allow.length) return allow.includes(user.email.toLowerCase());
  return env.NODE_ENV !== "production";
}
