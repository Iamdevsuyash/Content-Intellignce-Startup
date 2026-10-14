/**
 * What a verified provider webhook does: delivery states update the matching outreach row, and an
 * inbound STOP (or equivalent) opts the sender out. Provider-agnostic; the adapter has already
 * verified the signature and turned the call into events.
 */
import type { WhatsAppProvider, WhatsAppWebhookEvent } from "./providers/types";
import type { RetentionStore } from "./store";

export interface WebhookResult {
  statusUpdates: number;
  optedOut: number;
}

export async function applyWebhookEvents(store: RetentionStore, provider: Pick<WhatsAppProvider, "isOptOut">, events: WhatsAppWebhookEvent[]): Promise<WebhookResult> {
  const result: WebhookResult = { statusUpdates: 0, optedOut: 0 };
  for (const event of events) {
    if (event.type === "status") {
      if (await store.applyDeliveryStatus(event.messageId, event.status, event.error ?? null)) result.statusUpdates++;
    } else if (event.from && provider.isOptOut(event.text)) {
      result.optedOut += await store.optOutByPhone(event.from);
    }
  }
  return result;
}
