/**
 * WhatsApp Business API contracts. Sitare decides who is messaged, when and what is said (and
 * enforces consent, opt-out, cooldown and compliance in ../send.ts); a provider only carries the
 * message and reports back what happened. Swapping Twilio for Meta Cloud API, Gupshup or WATI
 * changes nothing upstream.
 */

export type WhatsAppProviderName = "twilio" | "mock";

export interface WhatsAppSendRequest {
  /** Recipient: digits with country code, e.g. 919876543210. */
  to: string;
  /** The message text. Sent as a free-form (session) message when no template is given. */
  text: string;
  /**
   * An approved template (`id` is the provider's identifier for it; `variables` fill its numbered
   * placeholders in order). WhatsApp only lets a business start a conversation, or write after 24
   * hours of silence from the person, with a template; free-form text works inside that window only.
   */
  template?: { id: string; variables: string[] };
  /** Where the provider reports delivery progress. */
  statusCallbackUrl?: string;
}

export interface WhatsAppSendResult {
  /** The provider's id for the message; delivery callbacks refer to it. */
  messageId: string;
  /** What the provider said right away. */
  status: "queued" | "sent";
}

/** A delivery state a provider reports for a message it carried. */
export type WhatsAppDeliveryStatus = "queued" | "sent" | "delivered" | "read" | "failed";

export type WhatsAppWebhookEvent =
  | { type: "status"; messageId: string; status: WhatsAppDeliveryStatus; error?: string }
  | { type: "inbound"; /** Sender: digits with country code. */ from: string; text: string; messageId?: string };

/** An incoming webhook call as the route received it. `rawBody` is exactly what was posted. */
export interface WhatsAppWebhookRequest {
  headers: Headers;
  rawBody: string;
}

export interface ResolvedWhatsAppConfig {
  provider: WhatsAppProviderName;
  /** Twilio: Account SID. */
  accountSid: string;
  /** Twilio: Auth Token (signs sends and webhooks). Mock: the secret its webhook signature uses. */
  authToken: string;
  /** The business's WhatsApp sender number, digits with country code. */
  from: string;
  /** Override for tests or a proxy. */
  baseUrl?: string;
  /**
   * The public https URL of /api/retention/webhook. Given to the provider as the status callback and
   * used to verify the signature (providers sign the URL they called). Without it webhooks are refused.
   */
  webhookUrl?: string;
}

export interface WhatsAppProvider {
  readonly name: WhatsAppProviderName;
  /** Hands one message to the provider. Never retried automatically: a retry after a dropped connection could message the person twice. */
  send(req: WhatsAppSendRequest, cfg: ResolvedWhatsAppConfig): Promise<WhatsAppSendResult>;
  /**
   * Verifies the webhook's signature and turns the call into events (delivery states, inbound
   * messages). Throws WebhookVerificationError when it cannot prove the call came from the provider.
   */
  parseWebhook(req: WhatsAppWebhookRequest, cfg: ResolvedWhatsAppConfig): WhatsAppWebhookEvent[];
  /** Whether an inbound message asks to stop receiving messages. */
  isOptOut(text: string): boolean;
}

export class WhatsAppProviderError extends Error {
  constructor(
    message: string,
    readonly provider: WhatsAppProviderName,
    readonly status?: number,
    /** A server error or dropped connection, as opposed to a rejected message. Informational: sends are not retried. */
    readonly retryable = false,
  ) {
    super(message);
    this.name = "WhatsAppProviderError";
  }
}

export class WebhookVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebhookVerificationError";
  }
}
