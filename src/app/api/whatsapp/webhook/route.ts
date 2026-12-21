import { NextResponse } from "next/server";
import { FEATURES } from "@/lib/features";
import { getWaStoreForSystem } from "@/lib/whatsapp";
import { resolveMarketingConfig } from "@/lib/whatsapp/cloud";
import { answerSubscribeChallenge, applyWebhookEvents, parseWebhookPayload, verifySignature, WebhookVerificationError } from "@/lib/whatsapp/webhook";

export const dynamic = "force-dynamic";

const text = (body: string, status: number) => new NextResponse(body, { status, headers: { "content-type": "text/plain" } });

/** Meta's subscribe handshake: echo the challenge when the verify token matches. */
export async function GET(req: Request) {
  const cfg = FEATURES.whatsappMarketing ? resolveMarketingConfig() : null;
  if (!cfg) return text("Not found", 404);
  const challenge = answerSubscribeChallenge(new URL(req.url).searchParams, cfg.webhookVerifyToken);
  return challenge === null ? text("Forbidden", 403) : text(challenge, 200);
}

/**
 * Delivery status and customer replies from Meta. Public (Meta calls it, there is no session) and so
 * authenticated only by the signature of the exact bytes received, checked before anything is parsed or
 * changed: a call that fails verification gets 403 and does nothing. Point the Meta app's WhatsApp webhook at
 * this URL with the same verify token as META_WEBHOOK_VERIFY_TOKEN and subscribe to the `messages` field.
 */
export async function POST(req: Request) {
  const cfg = FEATURES.whatsappMarketing ? resolveMarketingConfig() : null;
  if (!cfg) return text("Not found", 404);
  const raw = await req.text();
  try {
    verifySignature(raw, req.headers.get("x-hub-signature-256"), cfg.appSecret);
  } catch (err) {
    if (err instanceof WebhookVerificationError) return text("Forbidden", 403);
    throw err;
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return text("Bad request", 400);
  }
  try {
    await applyWebhookEvents(await getWaStoreForSystem(), parseWebhookPayload(body), undefined, { inbox: FEATURES.whatsappInbox });
    return text("ok", 200);
  } catch (err) {
    console.error("[sitare/whatsapp-webhook]", err);
    // 500 makes Meta retry, which is what we want for a database hiccup.
    return text("Error", 500);
  }
}
