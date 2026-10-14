/**
 * What the interface needs to know to feel like one business's own: its name and mark, the kind of
 * business in the owner's language, how to address the owner, the navigation in the business's own
 * words, and what is still missing from the profile. Pure, so it is shared by server and client
 * components and covered by tests.
 */
import type { Locale } from "@/lib/i18n";
import type { NavKey } from "@/lib/nav-keys";
import type { Workspace } from "@/lib/types";
import { getVertical } from "@/lib/verticals";
import { validColors } from "./brand-theme";

export interface WorkspaceIdentity {
  name: string;
  /** One or two letters for the mark shown when there is no logo. */
  initials: string;
  logoAssetId: string | null;
  /** The kind of business, e.g. "Skin & Hair clinic". */
  kind: string;
  /** Locality and city, e.g. "Kothrud, Pune". */
  place: string;
  /** Navigation labels that differ from the defaults for this kind of business. */
  nav: Partial<Record<NavKey, string>>;
  /** How the owner is addressed ("Dr. Mehta"), or null when there is no one to name. */
  owner: string | null;
}

/** Words that are not worth an initial in a business name. */
const SKIPPED = new Set(["dr", "dr.", "the", "&", "and", "डॉ", "डॉ.", "का", "की", "के"]);

/** Indic virama signs: they join a letter to the next one into a conjunct (क् + ल = क्ल). */
const VIRAMA = /[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D]/u;

/**
 * The first letter of a word with its own vowel sign (कि in किरण), but not the letters a virama
 * joins onto it: क्लिनिक gives क, since a monogram holds one letter, not a whole conjunct syllable.
 */
function firstLetter(word: string): string {
  const chars = Array.from(word.replace(/^[^\p{L}\p{N}]+/u, ""));
  if (chars.length === 0) return "";
  let letter = chars[0];
  for (const ch of chars.slice(1)) {
    if (!/\p{M}/u.test(ch) || VIRAMA.test(ch)) break;
    letter += ch;
  }
  return letter;
}

/** Up to two initials of a business name, titles and small words skipped. Handles Devanagari. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const meaningful = words.filter((w) => !SKIPPED.has(w.toLowerCase()));
  return (meaningful.length > 0 ? meaningful : words)
    .slice(0, 2)
    .map(firstLetter)
    .filter(Boolean)
    .join("")
    .toLocaleUpperCase();
}

/** `Dr. Name` (or `डॉ. Name`); a name that already carries the title is left as written. */
export function withTitle(name: string, locale: Locale): string {
  const trimmed = name.trim();
  if (/^(dr\.?|डॉ\.?)\s/i.test(trimmed)) return trimmed;
  return `${locale === "hi" ? "डॉ." : "Dr."} ${trimmed}`;
}

export function workspaceIdentity(workspace: Workspace, locale: Locale): WorkspaceIdentity {
  const pack = getVertical(workspace.industry);
  const nav: Partial<Record<NavKey, string>> = {};
  for (const [key, label] of Object.entries(pack.vocabulary)) nav[key as NavKey] = label[locale];

  const first = workspace.details.team.find((m) => m.showOnPosts) ?? workspace.details.team[0];
  return {
    name: workspace.name,
    initials: initialsOf(workspace.name),
    logoAssetId: workspace.brand.logoAssetId,
    kind: pack.label[locale],
    place: workspace.location,
    nav,
    owner: first ? (pack.honorific ? withTitle(first.name, locale) : first.name.trim()) : null,
  };
}

/** The colours the workspace is themed with: the business's own, else its kind of business's default. */
export function themeColors(workspace: Pick<Workspace, "industry" | "brand">): string[] {
  const own = validColors(workspace.brand.colors);
  if (own.length > 0) return own;
  const fallback = getVertical(workspace.industry).defaultColor;
  return fallback ? [fallback] : [];
}

export type DayPart = "morning" | "afternoon" | "evening";

/** Morning, afternoon or evening where the business is (its own time zone, not the server's). */
export function dayPart(now: Date, timeZone: string): DayPart {
  let hour: number;
  try {
    hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).format(now));
  } catch {
    hour = now.getUTCHours();
  }
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

/** Parts of the profile that make posts and the workspace feel complete, most useful first. */
export type ProfileGap = "logo" | "colors" | "contact" | "hours" | "doctors";

export function profileGaps(workspace: Workspace): ProfileGap[] {
  const { brand, details } = workspace;
  const gaps: ProfileGap[] = [];
  if (!brand.logoAssetId) gaps.push("logo");
  if (brand.colors.length === 0) gaps.push("colors");
  if (!details.contact.phone && !details.contact.whatsapp) gaps.push("contact");
  if (details.hours.length === 0) gaps.push("hours");
  if (getVertical(workspace.industry).honorific && details.team.length === 0) gaps.push("doctors");
  return gaps;
}
