/**
 * Meme cards for the manual editor. Pure: no files, no fonts, no AI, no network.
 *
 * Every layout is drawn by us (`meme-draw.ts`); no famous meme picture and no third-party image is shipped.
 * A card is a few words with blanks the owner fills in; the words around the blanks are fixed per language
 * (English and Hindi, from the brand's language) and everything about the business comes from the owner's
 * blanks or the Business Profile. `matchMemes` ranks the cards by plain keyword overlap, no model.
 */
import { z } from "zod";
import type { MessageKey } from "@/lib/i18n";
import type { Asset } from "@/lib/types";
import { displayHandle, type CardBusiness, type TemplateField } from "./templates";
import { FIELD_MAX_CHARS, MAX_FIELDS, type EditContext } from "./types";

export const MEME_KINDS = ["text", "format"] as const;
export type MemeKind = (typeof MEME_KINDS)[number];
/** `own` = drawn and worded by us. Anything shipped must be `own`; the owner's uploads are marked `uploaded`, never listed here. */
export type MemeLicence = "own";

/** How a card is laid out: text on a background, two panels, a caption over a picture, or a caption bar above one. */
export type MemeLayout = "stack" | "split" | "top-bottom" | "caption-bar";

/** Image-post sizes: portrait (4:5) is the default; the other two are folded away in the panel. */
export const MEME_SIZES = { square: { width: 1080, height: 1080 }, portrait: { width: 1080, height: 1350 }, story: { width: 1080, height: 1920 } } as const;
export type MemeSize = keyof typeof MEME_SIZES;
export const DEFAULT_MEME_SIZE: MemeSize = "portrait";
export const MEME_BACKGROUNDS = ["gradient", "solid"] as const;
/** Most pictures a card uses (the two panels of a split). */
export const MAX_MEME_IMAGES = 2;

export interface MemeTemplate {
  id: string;
  kind: MemeKind;
  layout: MemeLayout;
  label: MessageKey;
  hint: MessageKey;
  /** At most 4 blanks, required ones first. */
  fields: MemeField[];
  /** Pictures the layout can show: 0 = text only, but a background picture is still allowed. */
  images: 0 | 1 | 2;
  /** Plain keywords the suggestion ranking matches the upload context and the industry against. */
  tags: string[];
  licence: MemeLicence;
}

/** A blank of a meme card, with the ready-made words it starts with (editable, never about a particular business). */
export interface MemeField extends TemplateField {
  starter: MessageKey;
}

export type MemeLine = { role: "label" | "big"; text: string };
export interface MemePanel {
  label: string;
  caption: string;
}

/** What a card says, ready to draw. */
export type MemeCard =
  | { layout: "stack"; lines: MemeLine[]; tag: string | null }
  | { layout: "split"; panels: [MemePanel, MemePanel]; divider: string | null; tag: string | null }
  | { layout: "top-bottom"; top: string; bottom: string; tag: string | null }
  | { layout: "caption-bar"; caption: string; tag: string | null };

const f = (key: string, required: boolean, label: MessageKey, placeholder: MessageKey): MemeField => ({ key, required, label, placeholder, starter: `editor.memes.d.${key}` as MessageKey });
const text = (id: string, label: MessageKey, hint: MessageKey, fields: MemeField[], tags: string[]): MemeTemplate => ({ id, kind: "text", layout: "stack", label, hint, fields, images: 0, tags, licence: "own" });
const format = (id: string, layout: MemeLayout, images: 1 | 2, label: MessageKey, hint: MessageKey, fields: MemeField[], tags: string[]): MemeTemplate => ({ id, kind: "format", layout, label, hint, fields, images, tags, licence: "own" });

export const MEME_TEMPLATES: MemeTemplate[] = [
  text("pov", "editor.memes.tpl.pov.label", "editor.memes.tpl.pov.hint", [f("situation", true, "editor.memes.f.situation", "editor.memes.p.situation")], ["pov", "day", "morning", "story", "shop", "opening", "behind", "work"]),
  text("nobody-me", "editor.memes.tpl.nobody.label", "editor.memes.tpl.nobody.hint", [f("me", true, "editor.memes.f.me", "editor.memes.p.me")], ["nobody", "funny", "habit", "obsessed", "fan", "love", "favourite", "favorite"]),
  text("me-vs-me", "editor.memes.tpl.meVsMe.label", "editor.memes.tpl.meVsMe.hint", [f("a", true, "editor.memes.f.a", "editor.memes.p.a"), f("b", true, "editor.memes.f.b", "editor.memes.p.b")], ["me", "diet", "fitness", "gym", "food", "craving", "sweets", "choice", "decision"]),
  text("when", "editor.memes.tpl.when.label", "editor.memes.tpl.when.hint", [f("moment", true, "editor.memes.f.moment", "editor.memes.p.moment")], ["when", "moment", "customer", "customers", "rush", "queue", "monday", "weekend", "festival", "sale"]),
  text("unpopular", "editor.memes.tpl.unpopular.label", "editor.memes.tpl.unpopular.hint", [f("opinion", true, "editor.memes.f.opinion", "editor.memes.p.opinion")], ["opinion", "debate", "best", "better", "quality", "truth", "real", "honest"]),
  text("me-at", "editor.memes.tpl.meAt.label", "editor.memes.tpl.meAt.hint", [f("time", true, "editor.memes.f.time", "editor.memes.p.time"), f("doing", true, "editor.memes.f.doing", "editor.memes.p.doing")], ["time", "morning", "evening", "night", "tea", "coffee", "lunch", "routine", "daily", "open", "closing"]),
  text("fun-fact", "editor.memes.tpl.funFact.label", "editor.memes.tpl.funFact.hint", [f("fact", true, "editor.memes.f.fact", "editor.memes.p.fact")], ["fact", "tip", "did", "know", "learn", "recipe", "ingredient", "trivia"]),
  text("be-like", "editor.memes.tpl.beLike.label", "editor.memes.tpl.beLike.hint", [f("who", true, "editor.memes.f.who", "editor.memes.p.who"), f("says", true, "editor.memes.f.says", "editor.memes.p.says")], ["customer", "customers", "ग्राहक", "ask", "asks", "discount", "bargain", "price", "reaction", "regular", "staff", "team"]),
  format("this-vs-that", "split", 2, "editor.memes.tpl.thisVsThat.label", "editor.memes.tpl.thisVsThat.hint", [f("this", true, "editor.memes.f.this", "editor.memes.p.this"), f("that", true, "editor.memes.f.that", "editor.memes.p.that")], ["versus", "compare", "choice", "offer", "price", "new", "old", "homemade", "branded", "fresh", "packaged", "local"]),
  format("expectation-reality", "split", 2, "editor.memes.tpl.expectation.label", "editor.memes.tpl.expectation.hint", [f("expectation", true, "editor.memes.f.expectation", "editor.memes.p.expectation"), f("reality", true, "editor.memes.f.reality", "editor.memes.p.reality")], ["expectation", "reality", "before", "after", "result", "transformation", "dental", "skin", "hair", "beauty", "fitness", "makeover", "home", "decor"]),
  format("top-bottom", "top-bottom", 1, "editor.memes.tpl.topBottom.label", "editor.memes.tpl.topBottom.hint", [f("top", true, "editor.memes.f.top", "editor.memes.p.top"), f("bottom", false, "editor.memes.f.bottom", "editor.memes.p.bottom")], ["photo", "product", "reaction", "caption", "funny", "launch", "new", "arrival", "joke"]),
  format("caption-bar", "caption-bar", 1, "editor.memes.tpl.captionBar.label", "editor.memes.tpl.captionBar.hint", [f("caption", true, "editor.memes.f.caption", "editor.memes.p.caption")], ["photo", "caption", "team", "staff", "product", "story", "moment", "behind", "scenes", "offer"]),
];

export function memeById(id: string): MemeTemplate | undefined {
  return MEME_TEMPLATES.find((t) => t.id === id);
}

const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/**
 * A card's blanks filled with its ready-made words (`words` looks them up in the owner's language), so a meme is
 * complete the moment it is added. Words the owner already typed under the same blank are kept.
 */
export function starterFields(templateId: string, words: (key: MessageKey) => string, keep: Record<string, string> = {}): Record<string, string> {
  const tpl = memeById(templateId);
  if (!tpl) return {};
  return Object.fromEntries(tpl.fields.map((fd) => [fd.key, clean(keep[fd.key]) ? keep[fd.key] : words(fd.starter)]));
}

/** Keys of required blanks the owner has not filled in yet. */
export function missingMemeFields(templateId: string, fields: Record<string, string> | undefined): string[] {
  const tpl = memeById(templateId);
  if (!tpl) return [];
  return tpl.fields.filter((fd) => fd.required && !clean(fields?.[fd.key])).map((fd) => fd.key);
}

/* ------------------------------------------------ wording ------------------------------------------------ */

type V = (key: string) => string;
type Untagged<T> = T extends unknown ? Omit<T, "tag"> : never;
type Body = (v: V) => Untagged<MemeCard>;
const stack = (...lines: MemeLine[]): Untagged<MemeCard> => ({ layout: "stack", lines });
const label = (t: string): MemeLine => ({ role: "label", text: t });
const big = (t: string): MemeLine => ({ role: "big", text: t });
const split = (a: MemePanel, b: MemePanel, divider: string | null): Untagged<MemeCard> => ({ layout: "split", panels: [a, b], divider });

/** Words fixed by each card, per language. Hindi is listed for native review (see docs/plans/VIDEO_EDITOR.md). */
const WORDING: Record<string, Record<"en" | "hi", Body>> = {
  pov: { en: (v) => stack(label("POV:"), big(v("situation"))), hi: (v) => stack(label("कल्पना कीजिए:"), big(v("situation"))) },
  "nobody-me": {
    en: (v) => stack(label("Nobody:"), label("Absolutely nobody:"), label("Me:"), big(v("me"))),
    hi: (v) => stack(label("किसी ने कुछ नहीं पूछा:"), label("बिल्कुल किसी ने नहीं:"), label("मैं:"), big(v("me"))),
  },
  "me-vs-me": {
    en: (v) => stack(label("Me:"), big(v("a")), label("Also me:"), big(v("b"))),
    hi: (v) => stack(label("मैं:"), big(v("a")), label("वही मैं:"), big(v("b"))),
  },
  when: { en: (v) => stack(label("When…"), big(v("moment"))), hi: (v) => stack(label("जब…"), big(v("moment"))) },
  unpopular: { en: (v) => stack(label("Unpopular opinion:"), big(v("opinion"))), hi: (v) => stack(label("मेरी अलग राय:"), big(v("opinion"))) },
  "me-at": { en: (v) => stack(label(`Me at ${v("time")}:`), big(v("doing"))), hi: (v) => stack(label(`${v("time")} पर मैं:`), big(v("doing"))) },
  "fun-fact": { en: (v) => stack(label("Fun fact:"), big(v("fact"))), hi: (v) => stack(label("मज़ेदार बात:"), big(v("fact"))) },
  "be-like": { en: (v) => stack(label(`${v("who")} be like:`), big(v("says"))), hi: (v) => stack(label(`${v("who")} का हाल:`), big(v("says"))) },
  "this-vs-that": {
    en: (v) => split({ label: "This", caption: v("this") }, { label: "That", caption: v("that") }, "VS"),
    hi: (v) => split({ label: "यह", caption: v("this") }, { label: "वह", caption: v("that") }, "बनाम"),
  },
  "expectation-reality": {
    en: (v) => split({ label: "Expectation", caption: v("expectation") }, { label: "Reality", caption: v("reality") }, null),
    hi: (v) => split({ label: "उम्मीद", caption: v("expectation") }, { label: "हक़ीक़त", caption: v("reality") }, null),
  },
  "top-bottom": { en: (v) => ({ layout: "top-bottom", top: v("top"), bottom: v("bottom") }), hi: (v) => ({ layout: "top-bottom", top: v("top"), bottom: v("bottom") }) },
  "caption-bar": { en: (v) => ({ layout: "caption-bar", caption: v("caption") }), hi: (v) => ({ layout: "caption-bar", caption: v("caption") }) },
};

/** Whether a card has wording in a language. The library test requires both for every card. */
export function hasWording(templateId: string, language: "en" | "hi"): boolean {
  return typeof WORDING[templateId]?.[language] === "function";
}

/** The words for a card, or null when it is unknown or a required blank is empty. The business name is the small tag. */
export function composeMeme(templateId: string, fields: Record<string, string> | undefined, business: CardBusiness): MemeCard | null {
  const body = WORDING[templateId]?.[business.language];
  if (!body || missingMemeFields(templateId, fields).length) return null;
  const tag = clean(business.name) || displayHandle(business.handle) || null;
  return { ...body((key) => clean(fields?.[key])), tag } as MemeCard;
}

/* ------------------------------------------------ suggestions ------------------------------------------------ */

const tokens = (s: string) => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length >= 3);
/** Equal words, or one a stem of the other ("customer" and "customers"); short words must match exactly. */
const same = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/**
 * Every card, best match first: the score is how many of a card's keywords appear in what the owner typed at
 * upload (description and tags) or in the profile's industry. Ties keep the library order. No model, no network.
 */
export function matchMemes(context: Pick<EditContext, "description" | "tags"> | undefined, industry?: string): MemeTemplate[] {
  const words = [...tokens(context?.description ?? ""), ...(context?.tags ?? []).flatMap(tokens), ...tokens(industry ?? "")];
  const score = (t: MemeTemplate) => t.tags.filter((tag) => words.some((w) => same(w, tag))).length;
  return MEME_TEMPLATES.map((t, i) => ({ t, i, s: score(t) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.t);
}

/* ------------------------------------------------ request ------------------------------------------------ */

const requestFields = z.object({
  templateId: z.string().min(1).max(80).refine((id) => memeById(id) !== undefined, "Unknown meme card."),
  /** What the owner typed into the blanks. */
  fields: z
    .record(z.string().min(1).max(40), z.string().trim().max(FIELD_MAX_CHARS))
    .refine((v) => Object.keys(v).length <= MAX_FIELDS, `At most ${MAX_FIELDS} blanks per card.`)
    .default({}),
  /** Asset ids of the owner's pictures (Brand Assets or a fresh upload): panels of a format, or the background of a card. */
  images: z.array(z.string().min(1).max(100)).max(MAX_MEME_IMAGES).default([]),
  /** The background when no picture is chosen. */
  background: z.enum(MEME_BACKGROUNDS).default("gradient"),
  size: z.enum(["square", "portrait", "story"]).default(DEFAULT_MEME_SIZE),
});

/** Longest caption the post can carry (Instagram's limit). */
export const MEME_CAPTION_MAX = 2200;

/**
 * Body of `POST /api/editor/meme`: `preview` draws the post, `frame` draws the card as it sits in the video (for the
 * editor's live preview), `caption` writes the caption (and hashtags) with the generator's script stage, `post` draws
 * and saves, with the caption the owner kept or edited.
 */
export const memeBodySchema = z.discriminatedUnion("action", [
  /** `thumb` returns a small copy (270 px wide), for the card-style picker. */
  requestFields.extend({ action: z.literal("preview"), thumb: z.boolean().optional() }),
  requestFields.extend({ action: z.literal("frame") }),
  requestFields.extend({ action: z.literal("caption") }),
  requestFields.extend({ action: z.literal("post"), caption: z.string().trim().max(MEME_CAPTION_MAX).optional() }),
]);
export type MemeRequest = z.infer<typeof requestFields>;
export type MemeBody = z.infer<typeof memeBodySchema>;

/** A caption for the post with its hashtags, and what the generator's checks found (shown, never blocking). */
export interface MemeCaption {
  caption: string;
  warnings: string[];
}

export interface SavedMemePost {
  asset: Asset;
  /** The caption the owner kept, also stored in the asset's description (cut to its 500 characters); null when the post was made without one. */
  caption: string | null;
  /** The owner's pictures behind the post. `uploaded` means the owner supplied them and answers for the right to use them. */
  sources: { assetId: string; source: "uploaded" | "library" }[];
}
