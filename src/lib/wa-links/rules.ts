/**
 * Pure rules for WhatsApp tracking links: codes, the chat message, the business's number, and which
 * requests count as a tap. No I/O, so it is tested directly.
 */
import { randomInt } from "node:crypto";
import type { WaLinkLanguage } from "./types";

/** Letters and digits that cannot be misread for each other (no 0/o, 1/l/i). */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const CODE_LENGTH = 7;
const CODE_PATTERN = new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`);

/** A fresh random code: 31^7, about 27 billion, so a guessed code rarely names a real link. */
export function newCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/** Whether a URL segment can be a code at all (checked before any database lookup). */
export function isCode(value: string): boolean {
  return CODE_PATTERN.test(value);
}

/** The post's topic, short enough to read in a chat. */
export function linkLabel(topic: string): string {
  const clean = topic.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return [...clean].length > 60 ? `${[...clean].slice(0, 59).join("").trimEnd()}…` : clean;
}

/**
 * The message the customer's WhatsApp opens with. It names the post and carries the code, so the
 * business can tell which post an enquiry came from even without looking at the counts.
 */
export function prefillMessage(label: string, code: string, language: WaLinkLanguage): string {
  const ref = code.toUpperCase();
  if (language === "hi") return label ? `नमस्ते! मैंने आपकी पोस्ट "${label}" देखी, मुझे और जानकारी चाहिए। (Ref ${ref})` : `नमस्ते! मैंने आपकी पोस्ट देखी, मुझे और जानकारी चाहिए। (Ref ${ref})`;
  return label ? `Hi! I saw your post "${label}" and would like to know more. (Ref ${ref})` : `Hi! I saw your post and would like to know more. (Ref ${ref})`;
}

/**
 * The business's number as WhatsApp wants it: digits with the country code. A bare 10-digit number is
 * Indian (what onboarding stores); anything else must already carry a code. Null when it cannot be one.
 */
export function waNumber(input: string): string | null {
  const plus = input.trim().startsWith("+");
  let digits = input.replace(/\D/g, "");
  if (!plus && digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!plus && digits.length === 10) digits = `91${digits}`;
  if (digits.length < 11 || digits.length > 15 || digits.startsWith("0")) return null;
  return digits;
}

export function waUrl(number: string, message: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/**
 * Link previews: WhatsApp, Instagram, Facebook and others fetch a link as soon as it is posted or
 * pasted, and search engines crawl it. None of these is a person tapping, so none is counted.
 */
const NOT_A_PERSON = /bot|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|meta-externalagent|whatsapp|telegram|discord|skype|embedly|quora link|pinterest|vkshare|curl|wget|python|java\/|go-http|okhttp|axios|node-fetch|headless|lighthouse/i;

export interface TapRequest {
  method: string;
  userAgent: string;
  /** The browser already tapped this link recently (a cookie), so a repeat is not a new enquiry. */
  seenBefore: boolean;
}

/** Whether a request to the link counts as a tap. */
export function countsAsTap({ method, userAgent, seenBefore }: TapRequest): boolean {
  if (method !== "GET" || seenBefore) return false;
  const ua = userAgent.trim();
  return Boolean(ua) && !NOT_A_PERSON.test(ua);
}

/** The cookie that marks a link as already tapped from this browser, and how long it lasts. */
export const SEEN_COOKIE_PREFIX = "wl_";
export const SEEN_COOKIE_SECONDS = 24 * 60 * 60;
