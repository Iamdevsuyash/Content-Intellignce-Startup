/**
 * The WhatsApp inbox (flag `whatsappInbox`): customers' messages arrive through the webhook (webhook.ts stores
 * them); here the business reads them and answers.
 *
 * Meta's rule for answering: a free-form message may be sent only within 24 hours of the customer's last message
 * (the customer service window). After that only an approved template may be sent, which is what Campaigns do.
 * The window is checked here before anything is sent, so the business gets a clear reason instead of a Meta error.
 * Replying is customer-initiated service, so it is allowed whatever the contact's marketing consent is.
 */
import { isAccountLevelFailure } from "./errors";
import { CloudError, type CloudClient } from "./cloud/types";
import { loadCredentials } from "./credentials";
import type { WaStore } from "./store";
import type { WaContact, WaConversation, WaMessage } from "./types";

export const SERVICE_WINDOW_MS = 24 * 60 * 60_000;
/** Meta's limit for a text message body. */
export const MAX_REPLY_LENGTH = 4096;

export class InboxError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export interface ServiceWindow {
  open: boolean;
  /** ISO; when free-form replies stop being allowed (null when the customer never wrote). */
  closesAt: string | null;
}

export function serviceWindow(conversation: Pick<WaConversation, "lastInboundAt">, now: Date): ServiceWindow {
  if (!conversation.lastInboundAt) return { open: false, closesAt: null };
  const closes = Date.parse(conversation.lastInboundAt) + SERVICE_WINDOW_MS;
  return { open: now.getTime() < closes, closesAt: new Date(closes).toISOString() };
}

export interface InboxListItem extends WaConversation {
  /** The saved contact with this number, if any. */
  contactName: string | null;
  window: ServiceWindow;
}

/** The conversation list, newest first, with each one's contact name and reply window. */
export async function listInbox(store: WaStore, workspaceId: string, now: Date = new Date()): Promise<InboxListItem[]> {
  const [conversations, contacts] = await Promise.all([store.listConversations(workspaceId), store.listContacts(workspaceId)]);
  const byPhone = new Map(contacts.map((c) => [c.phone, c.name]));
  return conversations.map((c) => ({ ...c, contactName: byPhone.get(c.phone) ?? null, window: serviceWindow(c, now) }));
}

export interface InboxThread {
  conversation: WaConversation;
  messages: WaMessage[];
  contact: WaContact | null;
  window: ServiceWindow;
}

export async function loadThread(store: WaStore, workspaceId: string, conversationId: string, now: Date = new Date()): Promise<InboxThread> {
  const conversation = await store.getConversation(workspaceId, conversationId);
  if (!conversation) throw new InboxError("Conversation not found", 404);
  const [messages, contacts] = await Promise.all([store.listMessages(workspaceId, conversationId), store.listContacts(workspaceId)]);
  return { conversation, messages, contact: contacts.find((c) => c.phone === conversation.phone) ?? null, window: serviceWindow(conversation, now) };
}

export interface ReplyDeps {
  store: WaStore;
  client: CloudClient;
  workspaceId: string;
  actorId: string | null;
  now?: () => Date;
}

/**
 * Sends a free-form reply and stores it. A refusal from Meta is stored as a failed message with Meta's reason
 * (and returned, so the thread shows it) rather than thrown: the business sees what happened in place.
 * A timeout is stored as failed with a warning that it may still have arrived; it is never retried by itself.
 */
export async function replyToConversation(deps: ReplyDeps, conversationId: string, text: string): Promise<WaMessage> {
  const { store, client, workspaceId } = deps;
  const now = deps.now ?? (() => new Date());
  const body = text.trim();
  if (!body) throw new InboxError("Write a message first.");
  if (body.length > MAX_REPLY_LENGTH) throw new InboxError(`A WhatsApp message can be at most ${MAX_REPLY_LENGTH} characters.`);

  const conversation = await store.getConversation(workspaceId, conversationId);
  if (!conversation) throw new InboxError("Conversation not found", 404);
  if (!serviceWindow(conversation, now()).open) {
    throw new InboxError("It has been more than 24 hours since this customer last wrote, so WhatsApp only allows an approved template now. Send one from Campaigns, or wait for the customer to write again.", 409);
  }
  const creds = await loadCredentials(store, workspaceId);
  if (!creds) throw new InboxError("Connect a WhatsApp Business Account first.", 409);

  let providerMessageId: string | null = null;
  let error: string | null = null;
  try {
    providerMessageId = (await client.sendText(creds, { to: conversation.phone, body })).messageId;
  } catch (err) {
    if (!(err instanceof CloudError)) throw err;
    if (isAccountLevelFailure(err.failure)) await store.updateAccount(workspaceId, { status: "invalid" });
    error = err.failure.network ? `WhatsApp did not answer (${err.message}). The message may or may not have arrived; check before sending it again.` : err.message;
  }
  const message = await store.recordOutboundMessage(workspaceId, conversationId, {
    body,
    providerMessageId,
    status: providerMessageId ? "submitted" : "failed",
    error,
    sentById: deps.actorId,
    at: now().toISOString(),
  });
  if (!message) throw new InboxError("Conversation not found", 404);
  return message;
}
