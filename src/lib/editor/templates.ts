/**
 * Hook and follow-up templates for the manual editor. Pure: no files, no fonts, no AI.
 *
 * A template is a few words with blanks the owner fills in (what is in stock, what the offer is). The
 * words around the blanks are fixed per language; the numbers, items and offers are always typed by the
 * owner and never invented. Business name, handle and place come from the Business Profile. The server
 * draws the result (`overlay-draw.ts`); this file only decides the words and which blanks are needed.
 */
import type { MessageKey } from "@/lib/i18n";
import type { OverlayKind } from "./types";

export type CardLanguage = "en" | "hi";

export interface TemplateField {
  key: string;
  /** Must be filled before the template can be used. */
  required: boolean;
  label: MessageKey;
  placeholder: MessageKey;
}

/** The business facts a card may show, taken from the profile. */
export interface CardBusiness {
  name: string;
  /** Instagram handle with or without the leading @. */
  handle: string;
  /** Locality and city, already joined ("Gokulpuri, Delhi"). */
  place: string;
  language: CardLanguage;
}

/** What a card says: a big line, an optional smaller line, and the business name as a small tag. */
export interface CardText {
  headline: string;
  sub: string | null;
  tag: string | null;
}

export interface TemplateDef {
  id: string;
  kind: OverlayKind;
  label: MessageKey;
  /** One line telling the owner what the card is for. */
  hint: MessageKey;
  fields: TemplateField[];
  /** Seconds on screen unless the owner changes it. */
  durationSec: number;
}

const f = (key: string, required: boolean, label: MessageKey, placeholder: MessageKey): TemplateField => ({ key, required, label, placeholder });

export const TEMPLATES: TemplateDef[] = [
  { id: "hook-text", kind: "hook", label: "editor.tpl.hookText.label", hint: "editor.tpl.hookText.hint", durationSec: 3, fields: [f("line", true, "editor.tpl.f.line", "editor.tpl.p.line")] },
  {
    id: "hook-stock-drop",
    kind: "hook",
    label: "editor.tpl.stockDrop.label",
    hint: "editor.tpl.stockDrop.hint",
    durationSec: 3,
    fields: [f("item", true, "editor.tpl.f.item", "editor.tpl.p.item"), f("count", false, "editor.tpl.f.count", "editor.tpl.p.count")],
  },
  {
    id: "hook-sensory",
    kind: "hook",
    label: "editor.tpl.sensory.label",
    hint: "editor.tpl.sensory.hint",
    durationSec: 3,
    fields: [f("item", true, "editor.tpl.f.item", "editor.tpl.p.item"), f("detail", false, "editor.tpl.f.detail", "editor.tpl.p.detail")],
  },
  { id: "hook-local-alternative", kind: "hook", label: "editor.tpl.local.label", hint: "editor.tpl.local.hint", durationSec: 3, fields: [f("item", true, "editor.tpl.f.item", "editor.tpl.p.item")] },
  { id: "hook-secret-counter", kind: "hook", label: "editor.tpl.secret.label", hint: "editor.tpl.secret.hint", durationSec: 3, fields: [f("item", true, "editor.tpl.f.item", "editor.tpl.p.item")] },
  { id: "followup-follow", kind: "followup", label: "editor.tpl.follow.label", hint: "editor.tpl.follow.hint", durationSec: 3, fields: [f("line", false, "editor.tpl.f.why", "editor.tpl.p.why")] },
  {
    id: "followup-visit",
    kind: "followup",
    label: "editor.tpl.visit.label",
    hint: "editor.tpl.visit.hint",
    durationSec: 3,
    fields: [f("line", false, "editor.tpl.f.hours", "editor.tpl.p.hours")],
  },
  {
    id: "followup-offer",
    kind: "followup",
    label: "editor.tpl.offer.label",
    hint: "editor.tpl.offer.hint",
    durationSec: 3,
    fields: [f("offer", true, "editor.tpl.f.offer", "editor.tpl.p.offer"), f("until", false, "editor.tpl.f.until", "editor.tpl.p.until")],
  },
];

export function templatesOf(kind: OverlayKind): TemplateDef[] {
  return TEMPLATES.filter((t) => t.kind === kind);
}

export function templateById(id: string): TemplateDef | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** "@name" whatever the owner typed; empty when there is no handle. */
export function displayHandle(handle: string): string {
  const bare = clean(handle).replace(/^@+/, "").replace(/\s/g, "");
  return bare ? `@${bare}` : "";
}

/** Keys of required blanks the owner has not filled in yet. */
export function missingFields(templateId: string, fields: Record<string, string> | undefined): string[] {
  const tpl = templateById(templateId);
  if (!tpl) return [];
  return tpl.fields.filter((fd) => fd.required && !clean(fields?.[fd.key])).map((fd) => fd.key);
}

/** Words fixed by the template, per language. Hindi is listed for native review (see docs/plans/VIDEO_EDITOR.md). */
const WORDS = {
  en: {
    justIn: (item: string) => `Just in: ${item}`,
    onlyLeft: (n: string) => `Only ${n} left`,
    waitForIt: "Wait for it…",
    noNeed: "No need to go far",
    here: (item: string, place: string) => (place ? `${item} is right here in ${place}` : `${item} is right here`),
    secret: "Our secret counter",
    askFor: (item: string) => `Ask for ${item}`,
    follow: (who: string) => `Follow ${who}`,
    visit: (name: string) => `Visit ${name}`,
    till: (d: string) => `Till ${d}`,
  },
  hi: {
    justIn: (item: string) => `अभी आया: ${item}`,
    onlyLeft: (n: string) => `सिर्फ़ ${n} बचे हैं`,
    waitForIt: "ज़रा रुकिए…",
    noNeed: "दूर जाने की ज़रूरत नहीं",
    here: (item: string, place: string) => (place ? `${item} यहीं ${place} में मिलता है` : `${item} यहीं मिलता है`),
    secret: "हमारा सीक्रेट काउंटर",
    askFor: (item: string) => `${item} माँगिए`,
    follow: (who: string) => `${who} को फ़ॉलो करें`,
    visit: (name: string) => `${name} में आइए`,
    till: (d: string) => `${d} तक`,
  },
} as const;

const join = (...parts: (string | undefined)[]) => parts.map(clean).filter(Boolean).join(" · ");

/** The words for a template, or null when it is unknown or a required blank is empty. */
export function composeCard(templateId: string, fields: Record<string, string> | undefined, business: CardBusiness): CardText | null {
  if (!templateById(templateId) || missingFields(templateId, fields).length) return null;
  const w = WORDS[business.language];
  const v = (key: string) => clean(fields?.[key]);
  const name = clean(business.name);
  const handle = displayHandle(business.handle);
  const tag = name || null;

  switch (templateId) {
    case "hook-text":
      return { headline: v("line"), sub: null, tag };
    case "hook-stock-drop":
      return { headline: w.justIn(v("item")), sub: v("count") ? w.onlyLeft(v("count")) : null, tag };
    case "hook-sensory":
      return { headline: w.waitForIt, sub: join(v("item"), v("detail")) || null, tag };
    case "hook-local-alternative":
      return { headline: w.noNeed, sub: w.here(v("item"), clean(business.place)), tag };
    case "hook-secret-counter":
      return { headline: w.secret, sub: w.askFor(v("item")), tag };
    case "followup-follow":
      return { headline: w.follow(handle || name), sub: v("line") || null, tag: handle ? tag : null };
    case "followup-visit":
      return { headline: w.visit(name), sub: join(business.place, v("line")) || null, tag: null };
    case "followup-offer":
      return { headline: v("offer"), sub: v("until") ? w.till(v("until")) : null, tag };
    default:
      return null;
  }
}
