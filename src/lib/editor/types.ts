/**
 * Manual video editor contract — provider-neutral, no AI involved.
 *
 * The browser editor produces one small, validated `EditPlan`: which parts of the user's own videos and
 * photos to keep, where memes sit between them, how they join, the lighting look, and which cards (hook,
 * follow-up) sit on top. The server turns the plan into a `VideoTimeline` (see `plan.ts`) and a renderer makes the MP4.
 * Nothing here reads the video: the only "context" is what the user typed when uploading.
 */
import { z } from "zod";

/** Longest single source video the editor accepts, and the longest finished video: one minute. Matches the upload limit (`MAX_CLIP_SEC`); a test keeps the two equal. */
export const EDITOR_MAX_SEC = 60;
/** Shortest piece worth keeping; shorter ranges are an accidental drag. */
export const MIN_SEGMENT_SEC = 0.5;
/** A photo is shown for 0.5–8 s. */
export const PHOTO_MAX_SEC = 8;
export const MAX_SOURCES = 12;
export const MAX_SEGMENTS = 30;
export const MAX_OVERLAYS = 30;
/** Blanks a template can have, and the longest thing the owner can type into one. */
export const MAX_FIELDS = 4;
export const FIELD_MAX_CHARS = 60;
/** Memes in one video, and the pictures one meme can use (the two panels of a format). */
export const MAX_MEMES = 2;
export const MAX_OVERLAY_IMAGES = 2;
/** How long a meme part stays on screen: long enough to read, short enough to keep the video moving. */
export const MEME_PART_SEC = { min: 1, max: 6, default: 2.5 } as const;

/** "cut" is a hard join; the rest overlap the two pieces for `durationSec`. */
export const TRANSITION_KINDS = ["cut", "fade", "slide", "wipe", "zoom", "whip"] as const;
export type TransitionKind = (typeof TRANSITION_KINDS)[number];
export const TRANSITION_RANGE = { min: 0.2, max: 1 } as const;
export const DEFAULT_TRANSITION_SEC = 0.4;

/** The cards laid over the footage. A meme is not one of them: it is a part of its own (see `sourceSchema`). */
export const OVERLAY_KINDS = ["hook", "followup"] as const;
export type OverlayKind = (typeof OVERLAY_KINDS)[number];

const finite = z.number().finite();
const slider = finite.min(-1).max(1).default(0);

/** Manual lighting and colour sliders, -1..1, 0 = untouched. Applied to the whole video by the renderer. */
export const lookSchema = z.object({
  brightness: slider,
  contrast: slider,
  saturation: slider,
  /** Negative is cooler (bluer), positive is warmer. */
  warmth: slider,
});
export type Look = z.infer<typeof lookSchema>;
export const NEUTRAL_LOOK: Look = { brightness: 0, contrast: 0, saturation: 0, warmth: 0 };

export const transitionSchema = z.object({
  kind: z.enum(TRANSITION_KINDS),
  durationSec: finite.min(TRANSITION_RANGE.min).max(TRANSITION_RANGE.max).default(DEFAULT_TRANSITION_SEC),
});
export type Transition = z.infer<typeof transitionSchema>;

/** What the owner typed into a template's blanks (stock left, an offer). Never invented by the app. */
const fieldsSchema = z
  .record(z.string().min(1).max(40), z.string().trim().max(FIELD_MAX_CHARS))
  .refine((f) => Object.keys(f).length <= MAX_FIELDS, `At most ${MAX_FIELDS} blanks per template.`);
/** Asset ids of the owner's pictures behind a meme (panels or background). The server checks they belong to the workspace. */
const imagesSchema = z.array(z.string().min(1).max(100)).max(MAX_OVERLAY_IMAGES);

/**
 * What a part plays: an uploaded video or photo (an `Asset`; videos carry their length), or a meme card we draw
 * from a template and the owner's words. A meme is a part of its own between the clips, so it never covers footage.
 */
export const sourceSchema = z.discriminatedUnion("kind", [
  z.object({
    id: z.string().min(1).max(40),
    assetId: z.string().min(1).max(100),
    kind: z.literal("video"),
    durationSec: finite.positive().max(EDITOR_MAX_SEC, `Videos must be ${EDITOR_MAX_SEC} seconds or shorter.`),
  }),
  z.object({ id: z.string().min(1).max(40), assetId: z.string().min(1).max(100), kind: z.literal("photo") }),
  z.object({
    id: z.string().min(1).max(40),
    kind: z.literal("meme"),
    /** Key of a meme card (`meme-templates.ts`); the server refuses an unknown one when it draws. */
    templateId: z.string().min(1).max(80),
    fields: fieldsSchema.optional(),
    images: imagesSchema.optional(),
  }),
]);
export type Source = z.infer<typeof sourceSchema>;

/**
 * One kept piece. For a video it is a range of the source. For a photo or a meme `startSec` is 0 and the
 * length is how long it stays on screen. `transitionIn` joins it to the piece before it.
 */
export const segmentSchema = z.object({
  id: z.string().min(1).max(40),
  sourceId: z.string().min(1).max(40),
  startSec: finite.min(0),
  endSec: finite.positive(),
  transitionIn: transitionSchema.optional(),
});
export type Segment = z.infer<typeof segmentSchema>;

/** A template placed on the finished video; times are on the output, not the source. */
export const overlaySchema = z.object({
  id: z.string().min(1).max(40),
  kind: z.enum(OVERLAY_KINDS),
  /** Key of a saved template (hook, meme or follow-up); resolved by the template libraries. */
  templateId: z.string().min(1).max(80),
  startSec: finite.min(0),
  durationSec: finite.min(0.5).max(EDITOR_MAX_SEC),
  /** Words the template shows (a hook line). Never business data baked into code. */
  text: z.string().trim().max(120).optional(),
  fields: fieldsSchema.optional(),
  /** Keeps the overlay at the start or the end of the video when the cut changes (see `fitOverlays`). */
  anchor: z.enum(["start", "end"]).optional(),
});
export type Overlay = z.infer<typeof overlaySchema>;
export type MemeSource = Extract<Source, { kind: "meme" }>;

/** What the user typed on upload; the meme suggestions match against it (plain keywords, no model). */
export const editContextSchema = z.object({
  description: z.string().trim().max(500).default(""),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).default([]),
});
export type EditContext = z.infer<typeof editContextSchema>;

export const editPlanSchema = z
  .object({
    version: z.literal(1),
    sources: z.array(sourceSchema).min(1).max(MAX_SOURCES),
    context: editContextSchema.default({ description: "", tags: [] }),
    segments: z.array(segmentSchema).min(1).max(MAX_SEGMENTS),
    look: lookSchema.default({ brightness: 0, contrast: 0, saturation: 0, warmth: 0 }),
    overlays: z.array(overlaySchema).max(MAX_OVERLAYS).default([]),
  })
  .superRefine((plan, ctx) => {
    const sources = new Map(plan.sources.map((s) => [s.id, s]));
    if (sources.size !== plan.sources.length) ctx.addIssue({ code: "custom", path: ["sources"], message: "Source ids must be unique." });

    plan.segments.forEach((seg, i) => {
      const at = ["segments", i];
      const len = seg.endSec - seg.startSec;
      const source = sources.get(seg.sourceId);
      if (!source) ctx.addIssue({ code: "custom", path: [...at, "sourceId"], message: "This part uses a video or photo that is not in the plan." });
      else if (source.kind === "video") {
        if (seg.endSec > source.durationSec + 0.001) ctx.addIssue({ code: "custom", path: [...at, "endSec"], message: "This part ends after the video does." });
      } else if (source.kind === "meme") {
        if (seg.startSec !== 0) ctx.addIssue({ code: "custom", path: [...at, "startSec"], message: "A meme part starts at 0." });
        if (len < MEME_PART_SEC.min - 0.001 || len > MEME_PART_SEC.max + 0.001) ctx.addIssue({ code: "custom", path: [...at, "endSec"], message: `A meme stays on screen for ${MEME_PART_SEC.min} to ${MEME_PART_SEC.max} s.` });
      } else {
        if (seg.startSec !== 0) ctx.addIssue({ code: "custom", path: [...at, "startSec"], message: "A photo part starts at 0." });
        if (len > PHOTO_MAX_SEC) ctx.addIssue({ code: "custom", path: [...at, "endSec"], message: `A photo can stay on screen for at most ${PHOTO_MAX_SEC} s.` });
      }
      if (len < MIN_SEGMENT_SEC) ctx.addIssue({ code: "custom", path: at, message: `Keep at least ${MIN_SEGMENT_SEC} s of each part.` });
      if (i === 0 && seg.transitionIn) ctx.addIssue({ code: "custom", path: [...at, "transitionIn"], message: "The first part has nothing before it to join." });
      if (i > 0 && seg.transitionIn && seg.transitionIn.kind !== "cut") {
        const prev = plan.segments[i - 1];
        if (seg.transitionIn.durationSec >= Math.min(len, prev.endSec - prev.startSec)) ctx.addIssue({ code: "custom", path: [...at, "transitionIn", "durationSec"], message: "The transition is longer than the parts it joins." });
      }
    });
    if (new Set(plan.segments.map((s) => s.id)).size !== plan.segments.length) ctx.addIssue({ code: "custom", path: ["segments"], message: "Part ids must be unique." });
    if (new Set(plan.overlays.map((o) => o.id)).size !== plan.overlays.length) ctx.addIssue({ code: "custom", path: ["overlays"], message: "Overlay ids must be unique." });

    const total = planDuration(plan);
    if (total > EDITOR_MAX_SEC + 0.001) ctx.addIssue({ code: "custom", path: ["segments"], message: `The finished video can be at most ${EDITOR_MAX_SEC} seconds.` });
    plan.overlays.forEach((o, i) => {
      if (o.startSec + o.durationSec > total + 0.001) ctx.addIssue({ code: "custom", path: ["overlays", i], message: "This overlay runs past the end of the video." });
    });
    // A meme is a part of its own: at most two, each shown once.
    const memes = plan.sources.filter((s) => s.kind === "meme");
    if (memes.length > MAX_MEMES) ctx.addIssue({ code: "custom", path: ["sources"], message: `A video holds at most ${MAX_MEMES} memes.` });
    memes.forEach((m) => {
      if (plan.segments.filter((seg) => seg.sourceId === m.id).length > 1) ctx.addIssue({ code: "custom", path: ["segments"], message: "A meme shows once; add another meme instead." });
    });
  });
export type EditPlan = z.infer<typeof editPlanSchema>;

/** Length of the finished video: kept ranges added up, minus what each non-cut transition overlaps. */
export function planDuration(plan: { segments: Pick<Segment, "startSec" | "endSec" | "transitionIn">[] }): number {
  let total = 0;
  plan.segments.forEach((seg, i) => {
    total += seg.endSec - seg.startSec;
    if (i > 0 && seg.transitionIn && seg.transitionIn.kind !== "cut") total -= seg.transitionIn.durationSec;
  });
  return Math.round(total * 1000) / 1000;
}
