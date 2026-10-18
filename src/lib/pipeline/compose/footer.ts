/**
 * The facts strip at the foot of an image post: the practitioner's identity (name, qualification,
 * registration number), the business's contact line and, where required, an "AI-generated" mark.
 * Built from structured profile data and typeset by the composer, never written by a model, so a
 * phone number or registration number on a post is always exactly what the owner entered.
 *
 * Why it exists: the NMC advertising guidelines (06/10/2026) require electronic posts by doctors and
 * clinics to disclose name, qualifications and registration number (cl. 3.2, Expl. III–IV) and require
 * AI-generated content to carry a source mark (cl. 7.2).
 */
import type { Workspace } from "@/lib/types";
import { contentLanguageOf } from "@/lib/workspace/language";

export interface FooterLine {
  text: string;
  weight: 400 | 700;
  /** Font size in px on the 1080-wide post. */
  size: number;
}

export interface FooterContent {
  lines: FooterLine[];
  /** The "AI-generated" label, or null when it is not required. */
  mark: string | null;
  /** What the strip carries, for the composition report and quality check. */
  has: { doctor: boolean; contact: boolean; aiMark: boolean; /** Every practitioner shown has a registration number. */ registration: boolean };
}

const LABELS = {
  en: { reg: "Reg. No.", phone: "Ph", whatsapp: "WhatsApp", ai: "AI-generated" },
  hi: { reg: "पंजीकरण सं.", phone: "फ़ोन", whatsapp: "WhatsApp", ai: "AI द्वारा बनाया गया" },
} as const;

const MAX_DOCTORS = 2;

/** Groups a plain 10-digit Indian mobile number as "98765 43210"; anything else is shown as typed. */
export function displayPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return /^\d{10}$/.test(local) ? `${local.slice(0, 5)} ${local.slice(5)}` : phone.trim();
}

/** The strip for a workspace, or null when there is nothing to show. */
export function buildFooter(workspace: Pick<Workspace, "details" | "brand">): FooterContent | null {
  const { details, brand } = workspace;
  const L = LABELS[contentLanguageOf(brand.language) === "hi" ? "hi" : "en"];
  const lines: FooterLine[] = [];

  const doctors = details.compliance.doctorFooter ? details.team.filter((t) => t.showOnPosts && t.name.trim()).slice(0, MAX_DOCTORS) : [];
  for (const d of doctors) {
    const parts = [d.name.trim(), d.qualification.trim(), d.registrationNo.trim() && `${L.reg} ${d.registrationNo.trim()}`].filter(Boolean);
    lines.push({ text: parts.join(" · "), weight: 700, size: 28 });
  }

  const { contact, address } = details;
  const place = [address.locality, address.city].map((s) => s.trim()).filter(Boolean).join(", ");
  const whatsapp = contact.whatsapp.trim() && contact.whatsapp.replace(/\D/g, "") !== contact.phone.replace(/\D/g, "") ? `${L.whatsapp} ${displayPhone(contact.whatsapp)}` : "";
  const reach = [contact.phone.trim() && `${L.phone} ${displayPhone(contact.phone)}`, whatsapp, place].filter(Boolean);
  if (contact.phone.trim() || whatsapp) lines.push({ text: reach.join(" · "), weight: 400, size: 26 });

  const mark = details.compliance.aiMark ? L.ai : null;
  if (!lines.length && !mark) return null;
  return { lines, mark, has: { doctor: doctors.length > 0, contact: Boolean(contact.phone.trim() || whatsapp), aiMark: Boolean(mark), registration: doctors.length > 0 && doctors.every((d) => d.registrationNo.trim().length > 0) } };
}
