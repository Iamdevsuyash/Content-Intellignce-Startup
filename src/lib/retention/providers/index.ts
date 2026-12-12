/**
 * Sitare's WhatsApp Business API layer for retention: provider-agnostic, server-only. The app calls
 * `getWhatsAppProvider` / `resolveWhatsAppConfig`; it never talks to a provider directly.
 *
 * Opt-in: nothing is sent through an API unless `WHATSAPP_PROVIDER` names a provider (`twilio` or
 * `mock`) and, for Twilio, the account settings are present. Unset or `none` = API sending is off and
 * the assisted wa.me flow is all there is. `mock` sends nothing and is for tests and demos.
 */
import "server-only";
import { MOCK_DEFAULT_SECRET, mockWhatsAppProvider } from "./mock";
import { twilioWhatsAppProvider } from "./twilio";
import type { ResolvedWhatsAppConfig, WhatsAppProvider, WhatsAppProviderName } from "./types";
import type { OutreachKind, RetentionLanguage } from "../types";

export * from "./types";
export { isOptOutKeyword } from "./keywords";

const REGISTRY: Record<WhatsAppProviderName, WhatsAppProvider> = { twilio: twilioWhatsAppProvider, mock: mockWhatsAppProvider };

type Env = Record<string, string | undefined>;

const clean = (v: string | undefined) => v?.trim() ?? "";

/** The configured WhatsApp provider, or null when API sending is off or incompletely set up. */
export function resolveWhatsAppConfig(env: Env = process.env): ResolvedWhatsAppConfig | null {
  const choice = clean(env.WHATSAPP_PROVIDER).toLowerCase();
  const webhookUrl = clean(env.WHATSAPP_WEBHOOK_URL) || undefined;
  if (choice === "mock") return { provider: "mock", accountSid: "", authToken: clean(env.WHATSAPP_WEBHOOK_SECRET) || MOCK_DEFAULT_SECRET, from: "", webhookUrl };
  if (choice === "twilio") {
    const accountSid = clean(env.TWILIO_ACCOUNT_SID);
    const authToken = clean(env.TWILIO_AUTH_TOKEN);
    const from = clean(env.WHATSAPP_FROM).replace(/\D/g, "");
    if (!accountSid || !authToken || !from) return null;
    return { provider: "twilio", accountSid, authToken, from, baseUrl: clean(env.TWILIO_BASE_URL) || undefined, webhookUrl };
  }
  return null;
}

export function getWhatsAppProvider(cfg: ResolvedWhatsAppConfig): WhatsAppProvider {
  return REGISTRY[cfg.provider];
}

/** For the UI and logs: whether API sending is available, and through what. Never includes secrets. */
export function describeWhatsAppConfig(env: Env = process.env): { enabled: boolean; provider: WhatsAppProviderName | null } {
  const cfg = resolveWhatsAppConfig(env);
  return { enabled: Boolean(cfg), provider: cfg?.provider ?? null };
}

/**
 * The approved template to use for a kind of message, or null (then a free-form message is sent,
 * which WhatsApp only delivers inside the 24-hour window). `WHATSAPP_TEMPLATE_<KIND>_<LANG>` beats
 * `WHATSAPP_TEMPLATE_<KIND>`; kinds are APPOINTMENT, FOLLOWUP, RECALL, REVIEW and languages EN, HI. The value is
 * the provider's template id (Twilio: the Content SID, `HX...`).
 */
export function whatsAppTemplateFor(kind: OutreachKind, language: RetentionLanguage, env: Env = process.env): string | null {
  const base = `WHATSAPP_TEMPLATE_${kind.toUpperCase()}`;
  return clean(env[`${base}_${language.toUpperCase()}`]) || clean(env[base]) || null;
}
