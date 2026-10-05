import "server-only";
import type { Customer } from "@/lib/types";
import { portalPath } from "./service";

/** Absolute base URL for links sent to customers. */
export function siteOrigin(req: Request) {
  return process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || new URL(req.url).origin;
}

/** Customer as the business sees it, plus its portal URL. */
export function withPortal(req: Request, c: Customer) {
  return { ...c, portalUrl: `${siteOrigin(req)}${portalPath(c)}` };
}
