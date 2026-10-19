import { normalizePhone } from "@/lib/retention/phone";
import type { Audience, ConsentStatus, WaContact } from "./types";

export type SkipReason = "opted_out" | "no_consent" | "invalid_phone" | "duplicate_phone";

export const SKIP_REASON_TEXT: Record<SkipReason | "missing_variable" | "contact_removed", string> = {
  opted_out: "Opted out",
  no_consent: "No recorded marketing consent",
  invalid_phone: "Invalid phone number",
  duplicate_phone: "Duplicate phone number in this campaign",
  missing_variable: "Missing a value for a template variable",
  contact_removed: "Contact no longer exists",
};

/** Whether a contact may receive a marketing message right now. Checked at enqueue and again at send time. */
export function contactEligibility(c: Pick<WaContact, "phone" | "consentStatus" | "optedOutAt">): { eligible: true } | { eligible: false; reason: SkipReason } {
  if (c.optedOutAt || c.consentStatus === "opted_out") return { eligible: false, reason: "opted_out" };
  if (c.consentStatus !== "opted_in") return { eligible: false, reason: "no_consent" };
  if (!/^\d{11,15}$/.test(c.phone) || normalizePhone(`+${c.phone}`) !== c.phone) return { eligible: false, reason: "invalid_phone" };
  return { eligible: true };
}

export function matchesAudience(c: Pick<WaContact, "tags">, audience: Audience): boolean {
  if (audience.type === "all") return true;
  if (audience.tags.length === 0) return false;
  return audience.tags.some((t) => c.tags.includes(t));
}

export interface RecipientSelection {
  eligible: WaContact[];
  skipped: { contact: WaContact; reason: SkipReason }[];
}

/** Applies the audience, then consent, opt-out and phone checks; one message per phone number. */
export function selectRecipients(contacts: WaContact[], audience: Audience): RecipientSelection {
  const eligible: WaContact[] = [];
  const skipped: RecipientSelection["skipped"] = [];
  const seen = new Set<string>();
  for (const c of contacts) {
    if (!matchesAudience(c, audience)) continue;
    const check = contactEligibility(c);
    if (!check.eligible) {
      skipped.push({ contact: c, reason: check.reason });
      continue;
    }
    if (seen.has(c.phone)) {
      skipped.push({ contact: c, reason: "duplicate_phone" });
      continue;
    }
    seen.add(c.phone);
    eligible.push(c);
  }
  return { eligible, skipped };
}

/**
 * The consent a re-imported or edited record ends up with. Opt-out is absolute and only a deliberate
 * edit clears it; a file never downgrades someone who already opted in, and only an explicit yes upgrades.
 */
export function mergeConsent(existing: ConsentStatus, incoming: ConsentStatus | undefined): ConsentStatus {
  if (existing === "opted_out") return "opted_out";
  if (incoming === "opted_out") return "opted_out";
  if (incoming === "opted_in") return "opted_in";
  return existing;
}

const YES = new Set(["yes", "y", "true", "1", "opted in", "opted_in", "optin", "opt-in", "agreed", "consented"]);
const NO = new Set(["no", "n", "false", "0", "opted out", "opted_out", "optout", "opt-out", "unsubscribed", "stop"]);

/** Reads a consent cell. Blank or unrecognised is "unknown": consent is never inferred. */
export function parseConsentCell(raw: string | undefined): ConsentStatus {
  const v = (raw ?? "").trim().toLowerCase();
  if (YES.has(v)) return "opted_in";
  if (NO.has(v)) return "opted_out";
  return "unknown";
}

/** Inbound words that mean "stop messaging me": the whole message, case-insensitive; a sentence containing "stop" is not one. */
const OPT_OUT_WORDS = new Set(["stop", "stopall", "stop all", "unsubscribe", "cancel", "end", "quit", "optout", "opt out", "opt-out", "remove me", "रुकें", "बंद", "बंद करें", "रोकें"]);

export function isOptOutText(text: string): boolean {
  return OPT_OUT_WORDS.has(text.trim().toLowerCase().replace(/[.!]+$/, ""));
}
