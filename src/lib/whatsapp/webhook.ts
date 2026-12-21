/**
 * Meta WhatsApp webhooks (https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks).
 *
 * - Subscribe handshake: `GET ?hub.mode=subscribe&hub.verify_token=…&hub.challenge=…`; answer the challenge when
 *   the token matches.
 * - Events: `POST` with `X-Hub-Signature-256: sha256=<hex HMAC-SHA256 of the raw body keyed by the app secret>`.
 *   The body is `{ object: "whatsapp_business_account", entry: [{ id: <waba id>, changes: [{ field: "messages",
 *   value: { metadata: { phone_number_id }, statuses: [...], messages: [...] } }] }] }`. A status carries the
 *   message id (wamid), `sent | delivered | read | failed`, a unix timestamp, optional `errors` and, for the
 *   first status of a conversation, `pricing: { billable, category }`.
 *
 * The signature is checked before anything is parsed or changed. Every event finds its workspace through the
 * receiving phone number id, so a STOP sent to one business's number opts the sender out of that business only.
 * With the inbox on (flag `whatsappInbox`), every customer message is also stored in its conversation, and
 * delivery statuses of inbox replies are tracked like those of campaign messages.
 * Written to the documented format and tested against it; never run against live Meta traffic.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { isOptOutText } from "./consent";
import { advanceRecipientStatus } from "./status";
import type { RecipientPatch, WaStore } from "./store";
import type { RecipientStatus, WaMessageStatus, WaMessageType, WaRecipient } from "./types";

export class WebhookVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebhookVerificationError";
  }
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function signBody(rawBody: string, appSecret: string): string {
  return `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
}

/** Throws unless the header is the HMAC-SHA256 of exactly the bytes received. Without a configured secret nothing verifies. */
export function verifySignature(rawBody: string, header: string | null, appSecret: string): void {
  if (!appSecret) throw new WebhookVerificationError("No app secret is configured.");
  if (!header) throw new WebhookVerificationError("Missing signature.");
  if (!safeEqual(header.trim(), signBody(rawBody, appSecret))) throw new WebhookVerificationError("Signature does not match.");
}

/** The challenge to echo back, or null when this is not a valid subscription request. */
export function answerSubscribeChallenge(params: URLSearchParams, verifyToken: string): string | null {
  if (!verifyToken) return null;
  if (params.get("hub.mode") !== "subscribe") return null;
  const given = params.get("hub.verify_token") ?? "";
  if (!safeEqual(given, verifyToken)) return null;
  return params.get("hub.challenge");
}

export type WebhookEvent =
  | {
      kind: "status";
      phoneNumberId: string;
      messageId: string;
      status: "sent" | "delivered" | "read" | "failed";
      at: string | null;
      errorCode?: string;
      error?: string;
      billable?: boolean;
      pricingCategory?: string;
    }
  | {
      kind: "inbound";
      phoneNumberId: string;
      from: string;
      /** The text, a media caption, a button's label or a location; "" when there is none. */
      text: string;
      type: WaMessageType;
      /** The sender's WhatsApp profile name ("" when Meta sent none). */
      profileName?: string;
      at?: string | null;
      messageId?: string;
    };

const STATUSES = new Set(["sent", "delivered", "read", "failed"]);

interface RawValue {
  metadata?: { phone_number_id?: string };
  statuses?: {
    id?: string;
    status?: string;
    timestamp?: string;
    errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
    pricing?: { billable?: boolean; category?: string };
  }[];
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  messages?: RawMessage[];
}

interface RawMedia {
  caption?: string;
  filename?: string;
}
interface RawMessage {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  image?: RawMedia;
  video?: RawMedia;
  document?: RawMedia;
  audio?: RawMedia;
  sticker?: RawMedia;
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  contacts?: { name?: { formatted_name?: string } }[];
}

const MEDIA = new Set(["image", "video", "document", "audio", "sticker"]);
/** Not messages a person reads: a reaction to an earlier message, or a notice such as a number change. */
const IGNORED = new Set(["reaction", "system", "ephemeral"]);

/** A message's type and readable content, or null when it is not one to show. */
function messageContent(m: RawMessage): { type: WaMessageType; text: string } | null {
  const type = m.type ?? (m.text ? "text" : "");
  if (IGNORED.has(type)) return null;
  if (type === "text") return m.text?.body === undefined ? null : { type: "text", text: m.text.body };
  if (type === "button") return { type: "button", text: m.button?.text ?? "" };
  if (type === "interactive") return { type: "button", text: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "" };
  if (MEDIA.has(type)) {
    const media = m[type as "image"];
    return { type: type as WaMessageType, text: media?.caption ?? media?.filename ?? "" };
  }
  if (type === "location") {
    const l = m.location;
    const where = [l?.name, l?.address].filter(Boolean).join(", ");
    return { type: "location", text: where || (l?.latitude !== undefined && l?.longitude !== undefined ? `${l.latitude}, ${l.longitude}` : "") };
  }
  if (type === "contacts") return { type: "contacts", text: (m.contacts ?? []).map((c) => c.name?.formatted_name).filter(Boolean).join(", ") };
  return { type: "unsupported", text: "" };
}

const atOf = (ts: string | undefined) => (ts && /^\d+$/.test(ts) ? new Date(Number(ts) * 1000).toISOString() : null);

/** Turns Meta's payload into events. Anything unrecognised is ignored rather than failing the whole call. */
export function parseWebhookPayload(body: unknown): WebhookEvent[] {
  const out: WebhookEvent[] = [];
  const entries = (body as { entry?: { changes?: { field?: string; value?: RawValue }[] }[] } | null)?.entry;
  if (!Array.isArray(entries)) return out;
  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages" || !change.value) continue;
      const phoneNumberId = change.value.metadata?.phone_number_id;
      if (!phoneNumberId) continue;
      for (const s of change.value.statuses ?? []) {
        if (!s.id || !s.status || !STATUSES.has(s.status)) continue;
        const e = s.errors?.[0];
        out.push({
          kind: "status",
          phoneNumberId,
          messageId: s.id,
          status: s.status as "sent" | "delivered" | "read" | "failed",
          at: atOf(s.timestamp),
          ...(e ? { errorCode: e.code !== undefined ? String(e.code) : undefined, error: e.error_data?.details ?? e.message ?? e.title } : {}),
          ...(s.pricing ? { billable: s.pricing.billable, pricingCategory: s.pricing.category } : {}),
        });
      }
      const names = new Map((change.value.contacts ?? []).map((c) => [c.wa_id ?? "", c.profile?.name ?? ""]));
      for (const m of change.value.messages ?? []) {
        const content = messageContent(m);
        if (!m.from || !content) continue;
        out.push({ kind: "inbound", phoneNumberId, from: m.from.replace(/\D/g, ""), text: content.text, type: content.type, profileName: names.get(m.from) ?? "", at: atOf(m.timestamp), messageId: m.id });
      }
    }
  }
  return out;
}

export interface WebhookSummary {
  statusesApplied: number;
  /** Status events that changed nothing: repeats, out-of-order, or for rows not (yet) known. */
  statusesIgnored: number;
  optOuts: number;
  /** Customer messages stored in the inbox (repeats of an already stored message are not counted). */
  messagesStored: number;
  /** Events for a phone number no workspace has connected. */
  unknownAccount: number;
}

const FIELD_FOR: Record<string, keyof RecipientPatch> = { sent: "sentAt", delivered: "deliveredAt", read: "readAt", failed: "failedAt" };

/**
 * Applies events to the right workspace's rows. Statuses only move forward (see advanceRecipientStatus) and are
 * written compare-and-set, so repeated or out-of-order callbacks are harmless and concurrent ones cannot regress
 * a message. "Delivered" and "read" exist only because Meta said so.
 */
export interface WebhookOptions {
  /** Store customer messages and track reply statuses (flag `whatsappInbox`). Off: only STOP and campaign statuses are handled. */
  inbox?: boolean;
}

export async function applyWebhookEvents(store: WaStore, events: WebhookEvent[], now: () => Date = () => new Date(), options: WebhookOptions = {}): Promise<WebhookSummary> {
  const summary: WebhookSummary = { statusesApplied: 0, statusesIgnored: 0, optOuts: 0, messagesStored: 0, unknownAccount: 0 };
  for (const e of events) {
    const account = await store.findAccountByPhoneNumberId(e.phoneNumberId);
    if (!account) {
      summary.unknownAccount++;
      continue;
    }
    const ws = account.workspaceId;
    if (e.kind === "inbound") {
      if (options.inbox) {
        const stored = await store.recordInboundMessage(ws, { phone: e.from, profileName: e.profileName ?? "", providerMessageId: e.messageId ?? null, type: e.type, body: e.text, at: e.at ?? now().toISOString() });
        if (stored) summary.messagesStored++;
      }
      if ((e.type !== "text" && e.type !== "button") || !isOptOutText(e.text)) continue;
      const changed = await store.optOutByPhone(ws, e.from);
      if (changed > 0) {
        summary.optOuts += changed;
        await store.appendAudit(ws, { actorId: null, action: "contact.opt_out", entityType: "contact", detail: { via: "whatsapp reply", phoneEnding: e.from.slice(-4), contacts: changed } });
      }
      continue;
    }
    const applied = (await applyStatus(store, ws, e, now)) || (options.inbox === true && (await applyMessageStatus(store, ws, e)));
    if (applied) summary.statusesApplied++;
    else summary.statusesIgnored++;
  }
  return summary;
}

async function applyStatus(store: WaStore, ws: string, e: Extract<WebhookEvent, { kind: "status" }>, now: () => Date): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row: WaRecipient | null = await store.findRecipientByMessageId(ws, e.messageId);
    if (!row) return false;
    const next = advanceRecipientStatus(row.status, e.status);
    const patch: RecipientPatch = {};
    // Pricing facts can arrive on a repeat or later status; record them without touching the status.
    if (e.billable !== undefined && row.billable !== e.billable) patch.billable = e.billable;
    if (e.pricingCategory !== undefined && row.pricingCategory !== e.pricingCategory) patch.pricingCategory = e.pricingCategory;
    if (next) {
      patch.status = next;
      (patch as Record<string, unknown>)[FIELD_FOR[e.status]] = e.at ?? now().toISOString();
      if (next === "failed") {
        patch.errorCode = e.errorCode ?? null;
        patch.error = e.error ?? "WhatsApp reported that this message failed.";
      }
    }
    if (Object.keys(patch).length === 0) return false;
    // Compare-and-set on the status we read: a concurrent callback makes this miss, and we read again.
    if (await store.updateRecipient(ws, row.id, patch, row.status)) return next !== null;
  }
  return false;
}

/** A delivery status for an inbox reply. Same forward-only, compare-and-set rules as campaign recipients. */
async function applyMessageStatus(store: WaStore, ws: string, e: Extract<WebhookEvent, { kind: "status" }>): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const msg = await store.findMessageByProviderId(ws, e.messageId);
    if (!msg || msg.direction !== "out") return false;
    const next = advanceRecipientStatus(msg.status as RecipientStatus, e.status);
    if (!next) return false;
    const patch = next === "failed" ? { status: next as WaMessageStatus, error: e.error ?? "WhatsApp reported that this message failed." } : { status: next as WaMessageStatus };
    if (await store.updateMessageStatus(ws, msg.id, patch, msg.status)) return true;
  }
  return false;
}
