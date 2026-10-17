import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/**
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Returns a 401 response when the header
 * is missing or wrong (or no secret is configured), otherwise null.
 */
export function rejectUnauthorizedCron(req: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const ok = Boolean(secret) && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  return ok ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
