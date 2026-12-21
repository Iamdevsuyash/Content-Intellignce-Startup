/**
 * Offline stand-in for the Cloud API: connects, lists a few templates and "sends" instantly with a deterministic
 * message id, talking to nobody. Used when `WHATSAPP_MARKETING_PROVIDER=mock` (development, demos, tests) so no
 * real customer is ever messaged. It is not for production.
 *
 * Behaviours worth knowing: a number ending in `0000` is rejected as undeliverable (permanent failure);
 * a number ending in `0429` is always throttled (transient, so it shows the retry path).
 */
import { createHash } from "node:crypto";
import type { WaTemplateSync } from "../types";
import { CloudError, type CloudClient, type CloudCredentials, type PhoneNumberInfo, type SendTemplateRequest, type SendTemplateResult, type SendTextRequest } from "./types";

export const MOCK_TEMPLATES: WaTemplateSync[] = [
  { name: "festival_offer", language: "en", category: "MARKETING", status: "APPROVED", headerFormat: "IMAGE", headerText: "", body: "Hi {{1}}, our festival offer is on: {{2}}. Visit us this week!", footer: "Reply STOP to opt out", bodyVariables: 2 },
  { name: "new_arrivals", language: "en", category: "MARKETING", status: "APPROVED", headerFormat: "NONE", headerText: "", body: "Hello {{1}}, new arrivals are in store now.", footer: "", bodyVariables: 1 },
  { name: "weekend_special", language: "en", category: "MARKETING", status: "PENDING", headerFormat: "NONE", headerText: "", body: "Weekend special for you, {{1}}!", footer: "", bodyVariables: 1 },
];

export function createMockCloudClient(): CloudClient {
  return {
    provider: "mock",
    async validateConnection(): Promise<PhoneNumberInfo> {
      return { displayPhone: "+91 00000 00000 (mock)", verifiedName: "Mock Business", qualityRating: "GREEN" };
    },
    async subscribeApp() {},
    async listTemplates() {
      return MOCK_TEMPLATES.map((t) => ({ ...t }));
    },
    async sendTemplate(_creds: CloudCredentials, req: SendTemplateRequest): Promise<SendTemplateResult> {
      if (req.to.endsWith("0000")) throw new CloudError({ httpStatus: 400, code: 131026, message: "Mock: message undeliverable (number not on WhatsApp).", hadErrorBody: true });
      if (req.to.endsWith("0429")) throw new CloudError({ httpStatus: 429, code: 130429, message: "Mock: rate limit hit.", hadErrorBody: true });
      const digest = createHash("sha256").update(`${req.to}\n${req.templateName}\n${req.bodyValues.join("\u0001")}\n${Date.now()}`).digest("hex");
      return { messageId: `wamid.mock_${digest.slice(0, 20)}`, raw: { mock: true } };
    },
    async sendText(_creds: CloudCredentials, req: SendTextRequest): Promise<SendTemplateResult> {
      if (req.to.endsWith("0000")) throw new CloudError({ httpStatus: 400, code: 131026, message: "Mock: message undeliverable (number not on WhatsApp).", hadErrorBody: true });
      const digest = createHash("sha256").update(`${req.to}\n${req.body}\n${Date.now()}\n${Math.random()}`).digest("hex");
      return { messageId: `wamid.mock_${digest.slice(0, 20)}`, raw: { mock: true } };
    },
  };
}
