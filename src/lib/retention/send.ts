/**
 * Sending one retention message through a WhatsApp Business API provider (phase 1). The rules live
 * here, not in the provider adapters, so every provider is held to them:
 *
 *  1. The person must have recorded consent (`consent: confirmed`).
 *  2. Never an opted-out person.
 *  3. Not again within the cooldown for that kind of message (any channel; failed and blocked
 *     attempts do not count).
 *  4. The text passes the workspace's compliance check (the same one posts use). Unlike post copy, which only
 *     warns, an automated send is blocked: nobody re-reads it after the tap.
 *  5. Every attempt is recorded in RetentionOutreach (channel `whatsapp-api`) with its status, blocked ones too.
 *
 * Pure of I/O apart from the store and the provider it is given, so it is tested without either a database or an account.
 */
import { checkCompliance } from "@/lib/compliance";
import type { ComplianceRuleset } from "@/lib/types";
import { buildMessage, messageVars } from "./messages";
import { COOLDOWN_HOURS, recentlyContacted } from "./queue";
import type { ResolvedWhatsAppConfig, WhatsAppProvider } from "./providers/types";
import type { RetentionStore } from "./store";
import type { OutreachKind, RetentionContact, RetentionLanguage, RetentionOutreach } from "./types";

export type BlockReason = "no-consent" | "opted-out" | "cooldown" | "compliance";

export interface SendViaApiInput {
  contactId: string;
  kind: OutreachKind;
  language: RetentionLanguage;
  /** The message as the owner edited it. Ignored when a template is used (the template's own wording is sent). */
  message: string;
}

export interface SendViaApiDeps {
  store: RetentionStore;
  workspaceId: string;
  clinic: string;
  timeZone: string;
  ruleset: ComplianceRuleset;
  provider: WhatsAppProvider;
  cfg: ResolvedWhatsAppConfig;
  /** The approved template for this kind and language, if one is set up. */
  templateId: string | null;
  /** The business's Google review link, for review requests. */
  reviewUrl?: string;
  now?: Date;
}

export type SendOutcome =
  | { outcome: "sent"; outreach: RetentionOutreach; usedTemplate: boolean }
  | { outcome: "blocked"; reason: BlockReason; detail: string; outreach: RetentionOutreach }
  | { outcome: "failed"; detail: string; outreach: RetentionOutreach };

/**
 * Template placeholders {{1}}..{{4}}: first name, business, treatment, date/time; for a review request
 * {{4}} is the review link. WhatsApp rejects empty values.
 */
export function templateVariables(kind: OutreachKind, contact: RetentionContact, language: RetentionLanguage, clinic: string, timeZone: string, reviewUrl = ""): string[] {
  const v = messageVars(kind, contact, language, clinic, timeZone, reviewUrl);
  return [v.name, v.clinic, v.treatment, kind === "review" ? v.reviewUrl : v.when].map((s) => s.trim() || "-");
}

/** Returns null when the contact is not in this workspace. */
export async function sendViaApi(deps: SendViaApiDeps, input: SendViaApiInput): Promise<SendOutcome | null> {
  const { store, workspaceId } = deps;
  const now = deps.now ?? new Date();
  const contact = await store.getContact(workspaceId, input.contactId);
  if (!contact) return null;

  const usedTemplate = Boolean(deps.templateId);
  const message = usedTemplate ? buildMessage(input.kind, contact, input.language, deps.clinic, deps.timeZone, deps.reviewUrl) : input.message.trim();
  const base = { contactId: contact.id, kind: input.kind, language: input.language, message, channel: "whatsapp-api" as const, provider: deps.provider.name };

  const block = async (reason: BlockReason, detail: string): Promise<SendOutcome | null> => {
    const outreach = await store.recordOutreach(workspaceId, { ...base, status: "blocked", error: `${reason}: ${detail}` });
    return outreach ? { outcome: "blocked", reason, detail, outreach } : null;
  };

  if (contact.optedOutAt) return block("opted-out", "This person has opted out of messages.");
  if (contact.consent !== "confirmed") return block("no-consent", "Consent has not been recorded for this person. Record it on the Patients tab before sending through the API.");

  const history = await store.listOutreach(workspaceId, new Date(now.getTime() - COOLDOWN_HOURS[input.kind] * 3_600_000));
  if (recentlyContacted(history, contact.id, input.kind, now)) return block("cooldown", "This person was already messaged recently about this.");

  const findings = checkCompliance([message], deps.ruleset);
  if (findings.length) return block("compliance", `The message breaks advertising rules: ${findings.map((f) => `${f.title.en} ("${f.matched}")`).join("; ")}.`);

  // Record first, send second: a crash between the two leaves a pending row that holds the cooldown
  // (no duplicate message) rather than a message nobody can account for.
  const pending = await store.recordOutreach(workspaceId, { ...base, status: "pending" });
  if (!pending) return null;
  try {
    const result = await deps.provider.send(
      {
        to: contact.phone,
        text: message,
        ...(deps.templateId ? { template: { id: deps.templateId, variables: templateVariables(input.kind, contact, input.language, deps.clinic, deps.timeZone, deps.reviewUrl) } } : {}),
        ...(deps.cfg.webhookUrl ? { statusCallbackUrl: deps.cfg.webhookUrl } : {}),
      },
      deps.cfg,
    );
    const outreach = (await store.updateOutreach(workspaceId, pending.id, { status: result.status, providerMessageId: result.messageId })) ?? pending;
    return { outcome: "sent", outreach, usedTemplate };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    const outreach = (await store.updateOutreach(workspaceId, pending.id, { status: "failed", error: detail })) ?? pending;
    return { outcome: "failed", detail, outreach };
  }
}
