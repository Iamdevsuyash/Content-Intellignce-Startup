/**
 * Who may open the usage report: signed-in users whose email is listed in `USAGE_ADMIN_EMAILS`
 * (comma separated, case-insensitive). Unset or empty means nobody, so the report is off by default.
 * The report reads across every workspace, so it is not a workspace role.
 */
export function usageAdminEmails(env: Record<string, string | undefined> = process.env): string[] {
  return emailList(env.USAGE_ADMIN_EMAILS);
}

function emailList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Owner emails whose workspaces the report flags as team or test accounts (`USAGE_TEAM_EMAILS`).
 * Separate from the admin list on purpose: an admin may also own a real partner's workspace.
 */
export function usageTeamEmails(env: Record<string, string | undefined> = process.env): string[] {
  return emailList(env.USAGE_TEAM_EMAILS);
}

export function isUsageAdmin(user: { email: string } | null, admins: string[] = usageAdminEmails()): boolean {
  return Boolean(user?.email) && admins.includes(user!.email.trim().toLowerCase());
}
