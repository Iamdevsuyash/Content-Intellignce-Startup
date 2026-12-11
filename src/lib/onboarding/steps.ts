/**
 * Onboarding steps and their validation. Pure (no I/O) so the server actions and the tests share it.
 * Errors are message keys, so the form can show them in the owner's language.
 */
import type { MessageKey } from "@/lib/i18n";
import { BRAND_PALETTES } from "./palettes";
import { CONTENT_LANGUAGE_CODES, INDUSTRIES, WEEKDAYS, type ContentLanguage, type Industry, type OpeningHours, type Tone, type Weekday } from "@/lib/types";

export const ONBOARDING_STEPS = ["business", "offering", "contact", "doctors", "look"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** Steps stored as 1-based positions in `ONBOARDING_STEPS` (0 = not an onboarding workspace). */
export const stepNumber = (step: OnboardingStep) => ONBOARDING_STEPS.indexOf(step) + 1;
export const stepAt = (n: number): OnboardingStep | null => ONBOARDING_STEPS[n - 1] ?? null;

export const isHealthcare = (industry: Industry) => industry.startsWith("healthcare-");

/** The steps this business goes through: the doctor step is only for healthcare. */
export function stepsFor(industry: Industry): OnboardingStep[] {
  return ONBOARDING_STEPS.filter((s) => s !== "doctors" || isHealthcare(industry));
}

export function nextStep(industry: Industry, current: OnboardingStep): OnboardingStep | null {
  const steps = stepsFor(industry);
  return steps[steps.indexOf(current) + 1] ?? null;
}

export function previousStep(industry: Industry, current: OnboardingStep): OnboardingStep | null {
  const steps = stepsFor(industry);
  return steps[steps.indexOf(current) - 1] ?? null;
}

export type StepResult<T> = { ok: true; value: T } | { ok: false; error: MessageKey };

const fail = (error: MessageKey): { ok: false; error: MessageKey } => ({ ok: false, error });
const text = (formData: FormData, key: string) => {
  const v = formData.get(key);
  return typeof v === "string" ? v.trim() : "";
};
const all = (formData: FormData, key: string) => formData.getAll(key).filter((v): v is string => typeof v === "string").map((v) => v.trim()).filter(Boolean);
const unique = (items: string[], max: number) => [...new Set(items.map((s) => s.slice(0, 120)))].slice(0, max);

/* ---------------------------------- business ---------------------------------- */

export interface BusinessValues {
  industry: Industry;
  name: string;
  city: string;
  locality: string;
}

export function parseBusiness(formData: FormData): StepResult<BusinessValues> {
  const industry = INDUSTRIES.find((i) => i.value === text(formData, "industry"))?.value;
  const name = text(formData, "name").slice(0, 120);
  const city = text(formData, "city").slice(0, 100);
  if (!industry) return fail("onboarding.business.kind");
  if (!name) return fail("onboarding.business.nameRequired");
  if (!city) return fail("onboarding.business.cityRequired");
  return { ok: true, value: { industry, name, city, locality: text(formData, "locality").slice(0, 100) } };
}

/* ---------------------------------- offering ---------------------------------- */

export interface OfferingValues {
  specialties: string[];
  services: string[];
  audience: string[];
  goals: string[];
}

export const MIN_SERVICES = 2;

export function parseOffering(formData: FormData): StepResult<OfferingValues> {
  const services = unique(all(formData, "services"), 20);
  if (services.length < MIN_SERVICES) return fail("onboarding.offering.needServices");
  return {
    ok: true,
    value: {
      specialties: unique(all(formData, "specialties"), 30),
      services,
      audience: unique(all(formData, "audience"), 8),
      goals: unique(all(formData, "goals"), 6),
    },
  };
}

/* ---------------------------------- contact ---------------------------------- */

export interface ContactValues {
  phone: string;
  whatsapp: string;
  addressLine: string;
  pincode: string;
  mapsUrl: string;
  /** Only from Settings (onboarding does not ask); undefined keeps the saved link. */
  reviewUrl?: string;
  hours: OpeningHours[];
}

/** A 10-digit Indian mobile number from what people type ("98765 43210", "+91-98765-43210", "098765…"), or null. */
export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  const local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(local) ? local : null;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Hours rows arrive as "mon,tue,wed|10:00|19:00"; rows that are incomplete or inverted are dropped. */
export function parseHoursRow(row: string): OpeningHours | null {
  const [daysPart, open, close] = row.split("|");
  const days = (daysPart ?? "").split(",").filter((d): d is Weekday => (WEEKDAYS as readonly string[]).includes(d));
  if (!days.length || !TIME.test(open ?? "") || !TIME.test(close ?? "") || open >= close) return null;
  return { days: WEEKDAYS.filter((d) => days.includes(d)), open, close };
}

/** `requireReach: false` (Settings) lets a business without a number still save its hours and doctors. */
export function parseContact(formData: FormData, { requireReach = true }: { requireReach?: boolean } = {}): StepResult<ContactValues> {
  const phoneRaw = text(formData, "phone");
  const whatsappRaw = text(formData, "whatsapp");
  const phone = phoneRaw ? normalizeIndianPhone(phoneRaw) : "";
  const whatsapp = whatsappRaw ? normalizeIndianPhone(whatsappRaw) : "";
  if (phone === null || whatsapp === null) return fail("onboarding.contact.phoneInvalid");
  if (requireReach && !phone && !whatsapp) return fail("onboarding.contact.phoneNeeded");
  const pincode = text(formData, "pincode").replace(/\D/g, "").slice(0, 6);
  const maps = text(formData, "mapsUrl").slice(0, 400);
  const review = formData.has("reviewUrl") ? text(formData, "reviewUrl").slice(0, 400) : undefined;
  return {
    ok: true,
    value: {
      phone,
      whatsapp,
      addressLine: text(formData, "addressLine").slice(0, 200),
      pincode,
      mapsUrl: /^https?:\/\//i.test(maps) ? maps : "",
      ...(review === undefined ? {} : { reviewUrl: /^https?:\/\//i.test(review) ? review : "" }),
      hours: all(formData, "hours").map(parseHoursRow).filter((h): h is OpeningHours => h !== null).slice(0, 14),
    },
  };
}

/* ---------------------------------- doctors ---------------------------------- */

export interface DoctorRow {
  /** Id of a doctor already saved (kept when the row is edited); absent for a new one. */
  id?: string;
  name: string;
  qualification: string;
  registrationNo: string;
  showOnPosts: boolean;
}

export interface DoctorsValues {
  doctors: DoctorRow[];
  aiMark: boolean;
  doctorFooter: boolean;
}

/** The doctor rows of a form, empty rows dropped (Settings may have none; onboarding needs one). */
export function parseDoctorRows(formData: FormData): DoctorRow[] {
  const names = formData.getAll("doctorName").map(String);
  const qualifications = formData.getAll("doctorQualification").map(String);
  const registrations = formData.getAll("doctorRegistration").map(String);
  // Checkboxes post only when ticked, so each row carries its own hidden "show" value (see the form).
  const shows = formData.getAll("doctorShow").map(String);
  const ids = formData.getAll("doctorId").map(String);
  return names
    .map((name, i): DoctorRow => ({
      ...(ids[i]?.trim() ? { id: ids[i].trim().slice(0, 40) } : {}),
      name: name.trim().slice(0, 120),
      qualification: (qualifications[i] ?? "").trim().slice(0, 160),
      registrationNo: (registrations[i] ?? "").trim().slice(0, 60),
      showOnPosts: shows[i] !== "0",
    }))
    .filter((d) => d.name)
    .slice(0, 20);
}

export function parseDoctors(formData: FormData): StepResult<DoctorsValues> {
  const doctors = parseDoctorRows(formData);
  const doctorFooter = formData.has("doctorFooter");
  if (!doctors.length) return fail("onboarding.doctors.needDoctor");
  return { ok: true, value: { doctors, aiMark: formData.has("aiMark"), doctorFooter } };
}

/* ---------------------------------- look and feel ---------------------------------- */

export interface LookValues {
  colors: string[];
  tone: Tone;
  language: ContentLanguage;
  /** Absent = leave unchanged. */
  logoAssetId?: string | null;
}

/** Tones offered during onboarding: the three that suit a first post; the rest are in Settings. */
export const TONE_CHOICES = ["professional", "friendly", "educational"] as const satisfies readonly Tone[];
const HEX = /^#[0-9a-f]{6}$/i;

export function parseLook(formData: FormData): StepResult<LookValues> {
  const tone = text(formData, "tone") as Tone;
  const language = text(formData, "language") as ContentLanguage;
  const paletteId = text(formData, "palette");
  const palette = BRAND_PALETTES.find((p) => p.id === paletteId);
  const colors = palette ? palette.colors : all(formData, "colors").filter((c) => HEX.test(c)).slice(0, 3);
  if (!(TONE_CHOICES as readonly string[]).includes(tone) || !CONTENT_LANGUAGE_CODES.includes(language)) return fail("onboarding.saveError");
  const logo = formData.get("logoAssetId");
  return { ok: true, value: { colors: colors.map((c) => c.toLowerCase()), tone, language, ...(typeof logo === "string" ? { logoAssetId: logo.trim() || null } : {}) } };
}

