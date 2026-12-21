/**
 * The WhatsApp Cloud API as Sitare uses it. Campaign logic depends on this interface only, so the real Meta
 * client and the offline mock are interchangeable and nothing upstream knows which one is running.
 */
import type { MetaFailure } from "../errors";
import type { WaTemplateSync } from "../types";

export interface CloudCredentials {
  accessToken: string;
  phoneNumberId: string;
  wabaId: string;
}

export interface PhoneNumberInfo {
  displayPhone: string;
  verifiedName: string;
  qualityRating: string | null;
}

export interface SendTemplateRequest {
  /** Recipient: digits with country code. */
  to: string;
  templateName: string;
  /** Meta language code, e.g. "en" or "hi" or "en_US". */
  language: string;
  /** Values for {{1}}..{{n}} in the body, in order. */
  bodyValues: string[];
  /** The header image/video/document, for templates whose header is media. */
  headerMedia?: { format: "IMAGE" | "VIDEO" | "DOCUMENT"; url: string };
}

/** A free-form text reply. Meta allows it only within 24 hours of the customer's last message. */
export interface SendTextRequest {
  to: string;
  body: string;
}

export interface SendTemplateResult {
  /** Meta's message id (wamid); delivery webhooks refer to it. */
  messageId: string;
  /** The provider's answer, kept for support. Contains no credentials. */
  raw: unknown;
}

export interface CloudClient {
  readonly provider: "meta" | "mock";
  /** Proves the token can act on this phone number and returns its details. Throws CloudError. */
  validateConnection(creds: CloudCredentials): Promise<PhoneNumberInfo>;
  /** Makes Meta deliver this WhatsApp Business Account's webhooks to the app. */
  subscribeApp(creds: CloudCredentials): Promise<void>;
  /** Every template of the account with its approval status. */
  listTemplates(creds: CloudCredentials): Promise<WaTemplateSync[]>;
  /** Hands one template message to Meta. Never retried inside the client. Throws CloudError. */
  sendTemplate(creds: CloudCredentials, req: SendTemplateRequest): Promise<SendTemplateResult>;
  /** Hands one free-form text message to Meta (inbox replies). Never retried inside the client. Throws CloudError. */
  sendText(creds: CloudCredentials, req: SendTextRequest): Promise<SendTemplateResult>;
}

/** A failed call, with what the retry rules need to know. The message never contains the access token. */
export class CloudError extends Error {
  constructor(readonly failure: MetaFailure) {
    super(failure.message);
    this.name = "CloudError";
  }
}
