import { NextResponse } from "next/server";
import { DEMO_COOKIE } from "@/lib/demo/mode";

/** "Try Demo" entry point: sets the demo cookie and lands on the generator. No login required. */
export async function GET(req: Request) {
  const url = new URL("/generator", req.url);
  const res = NextResponse.redirect(url);
  res.cookies.set(DEMO_COOKIE, "demo", { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
