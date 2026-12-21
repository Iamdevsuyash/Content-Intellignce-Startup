import { NextResponse } from "next/server";
import { FEATURES } from "@/lib/features";
import { businessWhatsApp, getWaLinkStore } from "@/lib/wa-links";
import { isCode, SEEN_COOKIE_PREFIX, SEEN_COOKIE_SECONDS } from "@/lib/wa-links/rules";
import { followLink } from "@/lib/wa-links/service";

export const dynamic = "force-dynamic";

function notFound(message: string) {
  return new NextResponse(message, { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}

/**
 * Public WhatsApp tracking link: counts a tap (people only, once a day per browser) and opens a chat
 * with the business, the message naming the post. Stores no visitor data, only the count.
 */
async function handle(req: Request, code: string) {
  if (!FEATURES.waLinks || !isCode(code)) return notFound("This link does not exist.");
  const cookieName = `${SEEN_COOKIE_PREFIX}${code}`;
  const seenBefore = (req.headers.get("cookie") ?? "").split(/;\s*/).some((c) => c.startsWith(`${cookieName}=`));
  const result = await followLink(code, { method: req.method, userAgent: req.headers.get("user-agent") ?? "", seenBefore }, { store: await getWaLinkStore(), numberFor: businessWhatsApp });
  if (result.kind === "not_found") return notFound("This link does not exist.");
  if (result.kind === "no_number") return notFound("This business has not added a WhatsApp number yet.");
  const res = NextResponse.redirect(result.location, { status: 302, headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
  if (result.counted) res.cookies.set(cookieName, "1", { maxAge: SEEN_COOKIE_SECONDS, path: `/w/${code}`, httpOnly: true, sameSite: "lax", secure: new URL(req.url).protocol === "https:" });
  return res;
}

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(req, (await params).code);
}

export async function HEAD(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(req, (await params).code);
}
