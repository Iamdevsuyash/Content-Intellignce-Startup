/**
 * Google Business Profile "updates": turning a finished image post into what the owner pastes into
 * their profile (Google Maps / Search). Nothing here calls Google; the owner posts it by hand until
 * a Business Profile API integration exists.
 *
 * What differs from an Instagram post:
 * - The picture: Google shows updates in a landscape frame, so a 4:5 post is placed whole on a 4:3
 *   canvas (1200×900) with the brand colour on both sides instead of being cropped.
 * - The text: at most 1,500 characters, and the first line or two is all that shows before "More".
 *   Hashtags do nothing on Google. Google's posting rules reject updates with a phone number in the
 *   text (the Call button is for that), so numbers are taken out.
 * - A button: Google offers a fixed set. Clinics get "Learn more": the advertising rules forbid
 *   inviting people to book or call.
 */
import type { Industry } from "@/lib/types";

export const GOOGLE_POST_IMAGE = { width: 1200, height: 900 } as const;
export const GOOGLE_POST_MAX_CHARS = 1500;

/** The buttons Google lets an update carry. */
export type GoogleButton = "book" | "order" | "buy" | "learn_more" | "sign_up" | "call";

const BUTTON_BY_INDUSTRY: Partial<Record<Industry, GoogleButton>> = {
  restaurant: "order",
  ecommerce: "buy",
  education: "sign_up",
  beauty: "book",
  fitness: "book",
  "real-estate": "call",
  finance: "call",
};

/** The button to pick for this business; regulated businesses (clinics) always get "Learn more". */
export function googleButtonFor(industry: Industry, regulated: boolean): GoogleButton {
  if (regulated) return "learn_more";
  return BUTTON_BY_INDUSTRY[industry] ?? "learn_more";
}

/** A word starting with # (any script), with the space before it. */
const HASHTAG = /\s*#[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*/gu;

/**
 * An Indian phone number (mobile or landline, with or without +91 / 0 and separators), with a label
 * in front of it such as "Call us on" or "WhatsApp:".
 */
const PHONE =
  /(?:\b(?:call|phone|ph|tel|mob(?:ile)?|whats\s?app|contact)(?:\s+us)?(?:\s+(?:on|at))?\s*[:.-]?\s*)?(?<![\d+])(?:\+?91[\s.-]?|0)?(?:\d[\s.-]?){9}\d(?!\d)/giu;

export interface GooglePostText {
  text: string;
  /** What was taken out, so the owner knows why the text differs from the caption. */
  removed: { hashtags: number; phones: number; trimmed: boolean };
}

/**
 * The update text: the headline first (it is what shows before "More"), then the caption, without
 * hashtags or phone numbers, within Google's 1,500 characters (cut at a sentence end if possible).
 */
export function googlePostText(input: { caption: string; headline?: string }): GooglePostText {
  const caption = input.caption.normalize("NFC");
  const headline = input.headline?.trim();
  let text = headline && !caption.toLowerCase().includes(headline.toLowerCase()) ? `${headline}\n\n${caption}` : caption;

  const hashtags = text.match(HASHTAG)?.length ?? 0;
  text = text.replace(HASHTAG, "");
  const phones = text.match(PHONE)?.length ?? 0;
  text = text.replace(PHONE, "");

  text = text
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").replace(/\s+([,.!?।:])/g, "$1").replace(/[\s,:-]+$/, "").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const trimmed = [...text].length > GOOGLE_POST_MAX_CHARS;
  if (trimmed) text = cut(text, GOOGLE_POST_MAX_CHARS);
  return { text, removed: { hashtags, phones, trimmed } };
}

/** At most `max` characters: up to the last sentence end in the second half, else the last space, with "…". */
function cut(text: string, max: number): string {
  const chars = [...text];
  const head = chars.slice(0, max - 1).join("");
  const end = Math.max(...[". ", "! ", "? ", "। ", "\n"].map((mark) => head.lastIndexOf(mark)));
  if (end >= head.length / 2) return head.slice(0, end + 1).trim();
  const space = head.lastIndexOf(" ");
  return `${(space > 0 ? head.slice(0, space) : head).trim()}…`;
}

/** Where a picture goes inside the frame so it is whole and centred (contain, never cropped). */
export function containRect(src: { width: number; height: number }, frame: { width: number; height: number }) {
  const scale = Math.min(frame.width / src.width, frame.height / src.height);
  const width = Math.round(src.width * scale);
  const height = Math.round(src.height * scale);
  return { x: Math.round((frame.width - width) / 2), y: Math.round((frame.height - height) / 2), width, height };
}
