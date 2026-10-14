/**
 * Twilio WhatsApp (https://www.twilio.com/docs/whatsapp/api and /docs/messaging/api/message-resource).
 *
 * Send: `POST https://api.twilio.com/2010-04-01/Accounts/{AccountSid}/Messages.json`, HTTP Basic auth
 * (AccountSid:AuthToken), form-encoded `To=whatsapp:+<number>`, `From=whatsapp:+<sender>`, and either
 * `Body` (free-form, inside the 24-hour window) or `ContentSid` + `ContentVariables` (an approved
 * template; variables are a JSON object keyed "1", "2", ...), plus `StatusCallback`. A created
 * message answers 201 with `{sid, status, error_code, ...}`; an error answers `{code, message, status}`.
 *
 * Webhooks (delivery status and inbound replies) are form-encoded POSTs signed in `X-Twilio-Signature`
 * (https://www.twilio.com/docs/usage/webhooks/webhooks-security): base64 of the HMAC-SHA1, keyed by the
 * Auth Token, of the full URL Twilio called followed by every POST parameter sorted by name as name+value.
 * A status callback carries `MessageSid`, `MessageStatus` and, on failure, `ErrorCode`; an inbound
 * message carries `From`, `Body` and no `MessageStatus`.
 *
 * Written to the documented contract and tested only against stubbed responses. It has never been run
 * against a live Twilio account; verify with the Twilio sandbox before relying on it.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { isOptOutKeyword } from "./keywords";
import { WebhookVerificationError, WhatsAppProviderError, type ResolvedWhatsAppConfig, type WhatsAppDeliveryStatus, type WhatsAppProvider, type WhatsAppSendRequest, type WhatsAppSendResult, type WhatsAppWebhookEvent, type WhatsAppWebhookRequest } from "./types";

export const DEFAULT_TWILIO_URL = "https://api.twilio.com";
const TIMEOUT_MS = 30_000;

/** Twilio's message states mapped to ours; states that say nothing about delivery are left out. */
const STATUS_MAP: Record<string, WhatsAppDeliveryStatus> = {
  accepted: "queued",
  scheduled: "queued",
  queued: "queued",
  sending: "queued",
  sent: "sent",
  delivered: "delivered",
  read: "read",
  failed: "failed",
  undelivered: "failed",
};

const whatsappAddress = (digits: string) => `whatsapp:+${digits}`;
const digitsOf = (address: string) => address.replace(/^whatsapp:/i, "").replace(/\D/g, "");

/** The form Twilio's Messages endpoint takes for one message. */
export function buildSendForm(req: WhatsAppSendRequest, cfg: ResolvedWhatsAppConfig): URLSearchParams {
  const form = new URLSearchParams({ To: whatsappAddress(req.to), From: whatsappAddress(cfg.from) });
  if (req.template) {
    form.set("ContentSid", req.template.id);
    form.set("ContentVariables", JSON.stringify(Object.fromEntries(req.template.variables.map((v, i) => [String(i + 1), v]))));
  } else {
    form.set("Body", req.text);
  }
  if (req.statusCallbackUrl) form.set("StatusCallback", req.statusCallbackUrl);
  return form;
}

/** What Twilio signs: the URL, then each parameter's name and value, sorted by name (then value). */
export function signedPayload(url: string, params: URLSearchParams): string {
  const entries = [...params.entries()].sort(([ak, av], [bk, bv]) => (ak < bk ? -1 : ak > bk ? 1 : av < bv ? -1 : av > bv ? 1 : 0));
  return url + entries.map(([k, v]) => k + v).join("");
}

export function twilioSignature(authToken: string, url: string, params: URLSearchParams): string {
  return createHmac("sha1", authToken).update(signedPayload(url, params), "utf8").digest("base64");
}

interface TwilioMessage {
  sid?: string;
  status?: string;
  error_code?: number | null;
  error_message?: string | null;
  code?: number;
  message?: string;
}

export const twilioWhatsAppProvider: WhatsAppProvider = {
  name: "twilio",

  async send(req: WhatsAppSendRequest, cfg: ResolvedWhatsAppConfig): Promise<WhatsAppSendResult> {
    const url = `${cfg.baseUrl ?? DEFAULT_TWILIO_URL}/2010-04-01/Accounts/${encodeURIComponent(cfg.accountSid)}/Messages.json`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          authorization: `Basic ${Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString("base64")}`,
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json",
        },
        body: buildSendForm(req, cfg).toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new WhatsAppProviderError(`Twilio could not be reached: ${err instanceof Error ? err.message : String(err)}`, "twilio", undefined, true);
    }
    let body: TwilioMessage = {};
    try {
      body = JSON.parse(await res.text()) as TwilioMessage;
    } catch {
      if (res.ok) throw new WhatsAppProviderError("Twilio returned a response that is not JSON.", "twilio", res.status, true);
    }
    if (!res.ok) {
      const reason = res.status === 401 || res.status === 403 ? "Twilio rejected the account credentials." : (body.message ?? `Twilio returned ${res.status}`);
      throw new WhatsAppProviderError(`${reason}${body.code ? ` (Twilio error ${body.code})` : ""}`, "twilio", res.status, res.status >= 500 || res.status === 429);
    }
    if (!body.sid) throw new WhatsAppProviderError("Twilio did not return a message id.", "twilio", res.status, false);
    if (STATUS_MAP[body.status ?? ""] === "failed") {
      throw new WhatsAppProviderError(body.error_message ?? `Twilio could not send the message${body.error_code ? ` (error ${body.error_code})` : ""}.`, "twilio", res.status);
    }
    return { messageId: body.sid, status: STATUS_MAP[body.status ?? ""] === "sent" ? "sent" : "queued" };
  },

  parseWebhook(req: WhatsAppWebhookRequest, cfg: ResolvedWhatsAppConfig): WhatsAppWebhookEvent[] {
    if (!cfg.webhookUrl) throw new WebhookVerificationError("WHATSAPP_WEBHOOK_URL is not set, so the signature cannot be checked.");
    const given = req.headers.get("x-twilio-signature") ?? "";
    const params = new URLSearchParams(req.rawBody);
    const expected = twilioSignature(cfg.authToken, cfg.webhookUrl, params);
    if (!given || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) throw new WebhookVerificationError("Signature does not match.");

    const status = params.get("MessageStatus");
    if (status) {
      const messageId = params.get("MessageSid");
      const mapped = STATUS_MAP[status.toLowerCase()];
      if (!messageId || !mapped) return [];
      const code = params.get("ErrorCode");
      return [{ type: "status", messageId, status: mapped, ...(mapped === "failed" ? { error: `Twilio error ${code ?? "unknown"}` } : {}) }];
    }
    const from = params.get("From");
    if (from !== null && params.has("Body")) {
      return [{ type: "inbound", from: digitsOf(from), text: params.get("Body") ?? "", ...(params.get("MessageSid") ? { messageId: params.get("MessageSid") as string } : {}) }];
    }
    return [];
  },

  isOptOut: isOptOutKeyword,
};
