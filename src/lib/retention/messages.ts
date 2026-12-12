import type { OutreachKind, RetentionContact, RetentionLanguage } from "./types";

/**
 * Message templates. They are deliberately plain service messages — a reminder, a follow-up, a
 * check-in — with no offers, claims or comparisons, so they stay clear of advertising rules for
 * clinics (see src/lib/compliance on feature/onboarding). The owner can edit any message before
 * sending, so these are a starting point, not final copy.
 */

export interface MessageVars {
  name: string;
  clinic: string;
  treatment: string;
  /** Already formatted for the message language ("Tue, 14 Oct, 4:30 PM"). */
  when: string;
  /** The business's Google review link (review requests only). */
  reviewUrl: string;
}

type Template = (v: MessageVars) => string;

const EN: Record<OutreachKind, Template> = {
  appointment: (v) =>
    `Hello ${v.name}, this is a reminder from ${v.clinic} about your ${v.treatment ? `${v.treatment} ` : ""}appointment on ${v.when}. Please reply to confirm, or let us know if you need to change the time. Thank you.`,
  followup: (v) =>
    `Hello ${v.name}, this is ${v.clinic}. Your follow-up${v.treatment ? ` for ${v.treatment}` : ""} is due${v.when ? ` (${v.when})` : ""}. Please reply with a time that suits you and we will book it. Thank you.`,
  recall: (v) =>
    `Hello ${v.name}, it has been a while since your last visit to ${v.clinic}. If you would like to visit again${v.treatment ? ` for ${v.treatment}` : ""}, reply with a convenient time and we will arrange it. Thank you.`,
  // Asks everyone the same way and for honest feedback: Google forbids asking only happy customers or
  // offering anything in return, and clinics may not solicit praise (see the testimonial rule).
  review: (v) => `Hello ${v.name}, thank you for visiting ${v.clinic}. If you have a minute, we would value your honest feedback on Google: ${v.reviewUrl} Thank you.`,
};

const HI: Record<OutreachKind, Template> = {
  appointment: (v) =>
    `नमस्ते ${v.name} जी, ${v.clinic} की ओर से याद दिलाना चाहते हैं कि आपका ${v.treatment ? `${v.treatment} का ` : ""}अपॉइंटमेंट ${v.when} को है। कृपया पुष्टि के लिए जवाब दें, या समय बदलना हो तो बताएं। धन्यवाद।`,
  followup: (v) =>
    `नमस्ते ${v.name} जी, ${v.clinic} से संदेश। आपका${v.treatment ? ` ${v.treatment} का` : ""} फॉलो-अप ${v.when ? `(${v.when}) ` : ""}का समय हो गया है। कृपया अपनी सुविधा का समय बताएं, हम बुक कर देंगे। धन्यवाद।`,
  recall: (v) =>
    `नमस्ते ${v.name} जी, ${v.clinic} में आपको आए काफ़ी समय हो गया है। अगर आप${v.treatment ? ` ${v.treatment} के लिए` : ""} दोबारा आना चाहें, तो अपनी सुविधा का समय बताएं, हम व्यवस्था कर देंगे। धन्यवाद।`,
  review: (v) => `नमस्ते ${v.name} जी, ${v.clinic} आने के लिए धन्यवाद। अगर आपके पास एक मिनट हो, तो Google पर अपनी सच्ची राय ज़रूर बताएं: ${v.reviewUrl} धन्यवाद।`,
};

const LOCALE: Record<RetentionLanguage, string> = { en: "en-IN", hi: "hi-IN" };

/** "Tue, 14 Oct, 4:30 PM" / "मंगल, 14 अक्टूबर, शाम 4:30 बजे" style, in the workspace timezone. */
export function formatWhen(at: Date | string, language: RetentionLanguage, timeZone: string, withTime: boolean): string {
  const date = typeof at === "string" ? new Date(at) : at;
  return new Intl.DateTimeFormat(LOCALE[language], {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(date);
}

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? "";
}

/** The values a template is filled with; also what an approved provider template receives as its variables. */
export function messageVars(kind: OutreachKind, contact: RetentionContact, language: RetentionLanguage, clinic: string, timeZone: string, reviewUrl = ""): MessageVars {
  let when = "";
  if (kind === "appointment" && contact.appointmentAt) when = formatWhen(contact.appointmentAt, language, timeZone, true);
  if (kind === "followup" && contact.followUpOn) when = formatWhen(new Date(`${contact.followUpOn}T12:00:00Z`), language, "UTC", false);
  return { name: firstName(contact.name), clinic, treatment: contact.treatment, when, reviewUrl };
}

/** Builds the message for one contact. `clinic` is the business name; `reviewUrl` is only used by review requests. */
export function buildMessage(kind: OutreachKind, contact: RetentionContact, language: RetentionLanguage, clinic: string, timeZone: string, reviewUrl = ""): string {
  return (language === "hi" ? HI : EN)[kind](messageVars(kind, contact, language, clinic, timeZone, reviewUrl));
}
