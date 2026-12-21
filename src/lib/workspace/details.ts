import { z } from "zod";
import {
  CONTENT_LANGUAGE_CODES,
  DEFAULT_DETAILS,
  WEEKDAYS,
  type BusinessDetails,
  type ContentLanguage,
  type Workspace,
} from "@/lib/types";

/** `HH:MM`, 24-hour. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const text = (max: number) => z.string().trim().max(max).default("");

const teamMemberSchema = z.object({
  id: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1, "Name is required").max(120),
  role: text(80),
  qualification: text(160),
  registrationNo: text(60),
  showOnPosts: z.boolean().default(true),
});

const hoursSchema = z
  .object({
    days: z.array(z.enum(WEEKDAYS)).min(1).max(7),
    open: z.string().regex(TIME, "Use HH:MM"),
    close: z.string().regex(TIME, "Use HH:MM"),
  })
  .refine((h) => h.open < h.close, "Opening time must be before closing time");

/** Validates `BusinessDetails`. Every field has a default so older or partial rows still parse. */
export const businessDetailsSchema = z.object({
  specialties: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  contact: z
    .object({ phone: text(20), whatsapp: text(20), email: text(120), website: text(200), mapsUrl: text(400), reviewUrl: text(400) })
    .default(DEFAULT_DETAILS.contact),
  address: z
    .object({ line: text(200), locality: text(100), city: text(100), state: text(100), pincode: text(10) })
    .default(DEFAULT_DETAILS.address),
  hours: z.array(hoursSchema).max(14).default([]),
  customerLanguages: z.array(z.enum(CONTENT_LANGUAGE_CODES as [ContentLanguage, ...ContentLanguage[]])).max(5).default([]),
  team: z.array(teamMemberSchema).max(20).default([]),
  compliance: z
    .object({ ruleset: z.enum(["none", "nmc-india", "ayush-india"]).default("none"), aiMark: z.boolean().default(false), doctorFooter: z.boolean().default(false) })
    .default(DEFAULT_DETAILS.compliance),
  onboarding: z.object({ step: z.number().int().min(0).max(20).default(0), completedAt: z.string().nullable().default(null) }).default(DEFAULT_DETAILS.onboarding),
});

/**
 * Reads the stored JSON without ever failing: a value that does not parse falls back to its default
 * on its own, so one damaged field does not wipe the rest (contact, doctors, rules) out of the
 * workspace.
 */
export function normalizeDetails(raw: unknown): BusinessDetails {
  const input = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const whole = businessDetailsSchema.safeParse(input);
  if (whole.success) return whole.data as BusinessDetails;
  const out: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(businessDetailsSchema.shape)) {
    const part = schema.safeParse(input[key]);
    out[key] = part.success ? part.data : structuredClone(DEFAULT_DETAILS[key as keyof BusinessDetails]);
  }
  return out as unknown as BusinessDetails;
}

/** Applies a partial update: top-level fields are replaced, the small nested records are merged. */
export function mergeDetails(base: BusinessDetails, patch: Partial<BusinessDetails> | undefined): BusinessDetails {
  if (!patch) return base;
  return {
    ...base,
    ...patch,
    contact: { ...base.contact, ...patch.contact },
    address: { ...base.address, ...patch.address },
    compliance: { ...base.compliance, ...patch.compliance },
    onboarding: { ...base.onboarding, ...patch.onboarding },
  };
}

/**
 * Workspaces created before onboarding was structured have no onboarding record (step 0); they
 * count as set up. New ones start at step 1 and finish with a timestamp.
 */
export function isOnboarded(workspace: Pick<Workspace, "details">): boolean {
  const { step, completedAt } = workspace.details.onboarding;
  return completedAt !== null || step === 0;
}

/** Phone number for a `wa.me` link: digits only, India's country code added to a 10-digit number. */
export function whatsappDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}
