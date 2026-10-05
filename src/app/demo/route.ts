import { NextResponse } from "next/server";
import { DEMO_COOKIE } from "@/lib/demo/mode";
import { HOME_PATH } from "@/lib/features";

/** "Try Demo" entry point: sets the demo cookie and lands on the app home. No login required. */
export async function GET(req: Request) {
  const url = new URL(HOME_PATH, req.url);
  const res = NextResponse.redirect(url);
  res.cookies.set(DEMO_COOKIE, "demo", { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
