/**
 * Offline stand-in: "sends" instantly with a deterministic message id (the same recipient, text and
 * template always give the same one) and talks to nobody. Used by tests, demos and for trying the
 * flow without a provider account; it is only used when `WHATSAPP_PROVIDER=mock`, and it is not for
 * production (it sends nothing).
 *
 * Behaviours worth knowing: a number ending in `0000` is rejected as "not on WhatsApp". Its webhook
 * takes JSON `{"events":[...]}` (the WhatsAppWebhookEvent shape) signed with
 * `x-mock-signature: sha256=<hex HMAC-SHA256 of the raw body, keyed by WHATSAPP_WEBHOOK_SECRET>`.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isOptOutKeyword } from "./keywords";
import { WebhookVerificationError, WhatsAppProviderError, type ResolvedWhatsAppConfig, type WhatsAppDeliveryStatus, type WhatsAppProvider, type WhatsAppSendRequest, type WhatsAppSendResult, type WhatsAppWebhookEvent, type WhatsAppWebhookRequest } from "./types";

export const MOCK_SIGNATURE_HEADER = "x-mock-signature";
export const MOCK_DEFAULT_SECRET = "mock-secret";

export function signMockWebhook(rawBody: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
}

const STATUSES: readonly WhatsAppDeliveryStatus[] = ["queued", "sent", "delivered", "read", "failed"];

function toEvent(raw: unknown): WhatsAppWebhookEvent | null {
  if (typeof raw !== "object" || raw === null) return null;
  const e = raw as Record<string, unknown>;
  if (e.type === "status" && typeof e.messageId === "string" && STATUSES.includes(e.status as WhatsAppDeliveryStatus)) {
    return { type: "status", messageId: e.messageId, status: e.status as WhatsAppDeliveryStatus, ...(typeof e.error === "string" ? { error: e.error } : {}) };
  }
  if (e.type === "inbound" && typeof e.from === "string" && typeof e.text === "string") {
    return { type: "inbound", from: e.from.replace(/\D/g, ""), text: e.text, ...(typeof e.messageId === "string" ? { messageId: e.messageId } : {}) };
  }
  return null;
}

export const mockWhatsAppProvider: WhatsAppProvider = {
  name: "mock",

  async send(req: WhatsAppSendRequest): Promise<WhatsAppSendResult> {
    if (req.to.endsWith("0000")) throw new WhatsAppProviderError("Mock: that number is not on WhatsApp.", "mock", 400);
    const digest = createHash("sha256").update(`${req.to}\n${req.template ? `${req.template.id}\n${req.template.variables.join("\u0001")}` : req.text}`).digest("hex");
    return { messageId: `mock_wa_${digest.slice(0, 16)}`, status: "sent" };
  },

  parseWebhook(req: WhatsAppWebhookRequest, cfg: ResolvedWhatsAppConfig): WhatsAppWebhookEvent[] {
    const given = req.headers.get(MOCK_SIGNATURE_HEADER) ?? "";
    const expected = signMockWebhook(req.rawBody, cfg.authToken);
    if (given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) throw new WebhookVerificationError("Signature does not match.");
    let body: unknown;
    try {
      body = JSON.parse(req.rawBody);
    } catch {
      throw new WebhookVerificationError("Body is not JSON.");
    }
    const list = (body as { events?: unknown })?.events;
    return Array.isArray(list) ? list.map(toEvent).filter((e): e is WhatsAppWebhookEvent => e !== null) : [];
  },

  isOptOut: isOptOutKeyword,
};
