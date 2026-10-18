import { NextResponse } from "next/server";
import { FEATURES } from "@/lib/features";
import { getRetentionStore } from "@/lib/retention";
import { getWhatsAppProvider, resolveWhatsAppConfig, WebhookVerificationError } from "@/lib/retention/providers";
import { applyWebhookEvents } from "@/lib/retention/webhook";

export const dynamic = "force-dynamic";

/** Providers expect an empty TwiML-style answer; it is harmless to the others. */
const EMPTY = (status: number) => new NextResponse("<Response></Response>", { status, headers: { "content-type": "text/xml" } });

/**
 * Delivery status and inbound replies from the WhatsApp provider. Public (the provider calls it, there
 * is no session) and therefore authenticated only by the provider's signature, which is checked before
 * anything is read or changed: a call that fails verification gets 403 and does nothing. Configure the
 * provider with the URL in WHATSAPP_WEBHOOK_URL for both status callbacks and incoming messages.
 */
export async function POST(req: Request) {
  if (!FEATURES.retention) return EMPTY(404);
  const cfg = resolveWhatsAppConfig();
  if (!cfg) return EMPTY(404);
  const provider = getWhatsAppProvider(cfg);
  try {
    const events = provider.parseWebhook({ headers: req.headers, rawBody: await req.text() }, cfg);
    // Callbacks carry no workspace; the store matches by provider message id and phone number.
    const store = await getRetentionStore("webhook");
    await applyWebhookEvents(store, provider, events);
    return EMPTY(200);
  } catch (err) {
    if (err instanceof WebhookVerificationError) return EMPTY(403);
    console.error("[sitare/retention-webhook]", err);
    // 500 makes the provider retry, which is what we want for a database hiccup.
    return EMPTY(500);
  }
}
