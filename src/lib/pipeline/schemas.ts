/**
 * Stage output contracts for the content generation pipeline.
 *
 * Hard limits here are what the composer can physically lay out; the prompts ask for tighter
 * targets (`COPY_TARGETS`), and the quality-check stage enforces those and routes failures back.
 * Keeping the schemas lenient means a slightly long headline is fixed by a retry, not replaced
 * by the mock.
 */
import { z } from "zod";

/** Canvas for the image-post format (Instagram 4:5). */
export const IMAGE_POST_SIZE = { width: 1080, height: 1350 } as const;
/** Canvas for the short-video format (Reels, Shorts, TikTok: 9:16). */
export const VIDEO_SIZE = { width: 1080, height: 1920 } as const;
/** Planned length of a short video, in seconds (transitions included). */
export const VIDEO_DURATION = { min: 15, max: 30 } as const;
/** Cross-fade between video scenes, in seconds; scenes overlap by this much. */
export const VIDEO_TRANSITION_SEC = 0.5;
export const VIDEO_FPS = 30;

/** Copy lengths the prompts ask for (characters). Quality check enforces these. */
export const COPY_TARGETS = { headline: 40, supportingLine: 90, cta: 24, beat: 60 } as const;
/** Voiceover length the video prompt asks for (words); ~2.5 spoken words a second fits 15–30 s. */
export const VOICEOVER_TARGETS = { lineWords: 16, totalWords: 60 } as const;

/**
 * Spoken text as a TTS model should receive it: stage directions (`[pause]`, `*warmly*`),
 * speaker labels, hashtags and emoji removed, because TTS models read everything aloud.
 */
export function cleanSpoken(s: string): string {
  return s
    .replace(/\[[^\]]*\]|\*[^*]*\*/g, " ")
    .replace(/^\s*(narrator|voice ?over|vo|speaker)\s*:\s*/i, "")
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Free prose the model writes for us (reasons, descriptions, prompts, reviewer notes): cut to
 * `max` characters at a word boundary instead of rejected. Rejecting a whole storyboard because
 * its rationale ran long swapped it for the mock. Copy that is published keeps hard limits.
 */
export function prose(max: number, min = 0) {
  return z
    .string()
    .trim()
    .transform((s) => clampProse(s, max))
    .pipe(z.string().min(min));
}

export function clampProse(s: string, max: number): string {
  const chars = [...s];
  if (chars.length <= max) return s;
  const cut = chars.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.\-–—]+$/u, "") + "…";
}

const hashtag = z
  .string()
  .transform((t) => t.trim().replace(/^#+/, "").replace(/\s+/g, ""))
  .pipe(z.string().min(2).max(40));

/* ---------------------------------- script ---------------------------------- */

export const postScriptSchema = z.object({
  /** On-image headline. */
  headline: z.string().trim().min(3).max(80),
  /** On-image line under the headline; may be empty for very bold posts. */
  supportingLine: z.string().trim().max(160),
  /** On-image call to action, button-sized. */
  cta: z.string().trim().min(2).max(40),
  /** Post caption (not on the image). */
  caption: z.string().trim().min(20).max(2200),
  /** Without the leading #. */
  hashtags: z.array(hashtag).min(3).max(15),
  /** Accessibility description of the finished post. */
  altText: z.string().trim().min(10).max(300),
});
export type PostScript = z.infer<typeof postScriptSchema>;

/**
 * Words of a short video. The post fields keep their meaning: `headline` is the opening hook on
 * the first scene, `supportingLine` and `cta` go on the closing brand card, and `beats` are the
 * on-screen lines of the scenes in between, one each.
 */
export const videoScriptSchema = postScriptSchema.extend({
  beats: z.array(z.string().trim().min(3).max(100)).min(2).max(4),
  /**
   * What a narrator says: one entry per scene (the hook first) and a last one for the closing
   * card. Missing entries fall back to the scene's on-screen line, or the CTA for the card.
   */
  voiceover: z.array(z.string().transform(cleanSpoken).pipe(prose(240))).max(6).default([]),
});
export type VideoScript = z.infer<typeof videoScriptSchema>;

/** Script schema for a format: parsing a video script with the post schema would drop its beats. */
export function scriptSchemaFor(format: "image_post" | "video") {
  return format === "video" ? videoScriptSchema : postScriptSchema;
}

/* ---------------------------------- storyboard ---------------------------------- */

/**
 * Layouts the composer implements. Descriptions are shown to the LLM so it can pick one.
 * Adding a layout means adding it here and in the composer.
 */
export const POST_TEMPLATES = {
  "full-bleed": "Image fills the canvas; a soft gradient behind the text keeps it readable. Best for strong, simple photos.",
  split: "Image fills the top ~60%; the text sits on a solid brand-colour panel below. Best for busy photos or long supporting lines.",
  framed: "Solid brand-colour background with the image inset as a rounded card; text above and below. Best for products and portraits.",
  card: "Image fills the canvas; the text sits on a solid brand-colour card over it, so readability never depends on the photo. Best for busy or bright photos.",
  poster: "Type-led: headline, supporting line and CTA fill a solid brand-colour canvas, with a wide image as a rounded card at the bottom. Best for offers, announcements and tips.",
} as const;
export type PostTemplate = keyof typeof POST_TEMPLATES;
export const POST_TEMPLATE_IDS = Object.keys(POST_TEMPLATES) as [PostTemplate, ...PostTemplate[]];

/** Video scene layout: the picture fills the vertical frame and moves; text stays in the safe area. */
export const VIDEO_TEMPLATES = {
  reel: "Full-screen vertical picture with slow camera motion; the text sits inside the Reels/Shorts safe area over a soft gradient.",
  "reel-card": "Same moving picture; the text sits on a solid brand-colour card inside the safe area, readable over any footage.",
} as const;
export type VideoTemplate = keyof typeof VIDEO_TEMPLATES;
export const VIDEO_TEMPLATE_IDS = Object.keys(VIDEO_TEMPLATES) as [VideoTemplate, ...VideoTemplate[]];
/** Any layout a storyboard scene can use. */
export type SceneTemplate = PostTemplate | VideoTemplate;
export const SCENE_TEMPLATE_IDS = [...POST_TEMPLATE_IDS, ...VIDEO_TEMPLATE_IDS] as [SceneTemplate, ...SceneTemplate[]];
/** Layouts the composer can render: scene templates plus the video's closing brand card. */
export type LayoutId = SceneTemplate | "end-card";
export const LAYOUT_IDS = [...SCENE_TEMPLATE_IDS, "end-card"] as [LayoutId, ...LayoutId[]];

/** How one scene gives way to the next. */
export const TRANSITIONS = ["fade", "slide", "wipe"] as const;
export type Transition = (typeof TRANSITIONS)[number];

/**
 * Video looks: a scene layout plus a transition, chosen as one name so the pieces always go
 * together. Code expands the name (`buildVideoStoryboard`); descriptions are shown to the LLM.
 */
export const VIDEO_STYLES = {
  classic: { template: "reel", transition: "fade", description: "Text over a soft gradient, gentle cross-fades. The safe default." },
  card: { template: "reel-card", transition: "fade", description: "Text on solid brand-colour cards, gentle cross-fades. For busy footage or longer lines." },
  dynamic: { template: "reel", transition: "slide", description: "Text over a gradient, quick slides between scenes. For energetic topics: launches, events, offers." },
  bold: { template: "reel-card", transition: "wipe", description: "Text on cards, hard wipes between scenes. For sales and strong calls to action." },
} as const satisfies Record<string, { template: VideoTemplate; transition: Transition; description: string }>;
export type VideoStyle = keyof typeof VIDEO_STYLES;
export const VIDEO_STYLE_IDS = Object.keys(VIDEO_STYLES) as [VideoStyle, ...VideoStyle[]];

/** Camera motion over a video scene's picture. */
export const MOTIONS = ["zoom-in", "zoom-out", "pan-left", "pan-right", "none"] as const;
export type Motion = (typeof MOTIONS)[number];

/** Asset types a scene can be filled with (logos and generated images are handled separately). */
export const SCENE_ASSET_TYPES = ["photo", "product", "team", "marketing"] as const;
export const TEXT_ROLES = ["headline", "supporting", "cta"] as const;
export type TextRole = (typeof TEXT_ROLES)[number];

const sceneVisualDraftSchema = z.object({
  /** What the image shows, in plain words. Asset selection matches this against asset metadata. */
  description: prose(400, 10),
  /** Asset types that would suit this scene, best first. */
  preferredAssetTypes: z.array(z.enum(SCENE_ASSET_TYPES)).max(4).default([]),
  /** Scene description for the image model (subject, setting, lighting, style). No text. */
  imagePrompt: prose(600, 10),
});

/** What the LLM returns for an image post. Text is not copied by the model; code fills it from the script. */
export const storyboardDraftSchema = z.object({
  scenes: z
    .array(
      z.object({
        template: z.enum(POST_TEMPLATE_IDS),
        visual: sceneVisualDraftSchema,
        /** Where the text block goes; the template may constrain it. */
        textPosition: z.enum(["top", "center", "bottom"]).default("bottom"),
        colorScheme: z.enum(["dark", "light", "brand"]).default("brand"),
        logoPlacement: z.enum(["top-left", "top-right", "bottom-left", "bottom-right", "none"]).default("top-left"),
        /** Text roles to show, in reading order. Headline is always added if missing. */
        textRoles: z.array(z.enum(TEXT_ROLES)).min(1).max(3).default(["headline", "supporting", "cta"]),
      }),
    )
    .min(1)
    .max(1), // an image post is one scene (videos use `videoStoryboardDraftSchema`)
  /** One line on why this layout fits the topic and assets. */
  rationale: prose(400).default(""),
});
export type StoryboardDraft = z.infer<typeof storyboardDraftSchema>;

/**
 * What the LLM returns for a video: the visual plan of each scene, in the order of the script
 * (hook first, then one scene per beat). Text and timing are filled in by code.
 */
export const videoStoryboardDraftSchema = z.object({
  scenes: z
    .array(
      z.object({
        visual: sceneVisualDraftSchema,
        motion: z.enum(MOTIONS).default("zoom-in"),
        textPosition: z.enum(["top", "center", "bottom"]).default("bottom"),
        colorScheme: z.enum(["dark", "light", "brand"]).default("dark"),
      }),
    )
    .min(1)
    .max(6),
  /** Scene layout and transition as one named look (see `VIDEO_STYLES`). */
  style: z.enum(VIDEO_STYLE_IDS).default("classic"),
  /** Colours of the closing brand card. */
  endCardScheme: z.enum(["dark", "light", "brand"]).default("brand"),
  rationale: prose(400).default(""),
});
export type VideoStoryboardDraft = z.infer<typeof videoStoryboardDraftSchema>;

const textZoneSchema = z.object({ role: z.enum(TEXT_ROLES), text: z.string().min(1) });

/** Final storyboard stored in `stages.storyboard.output` and consumed by later stages. */
export const sceneSchema = z.object({
  id: z.string(),
  /** Seconds on screen, including the cross-fade into the next scene; null for still images. */
  durationSec: z.number().positive().nullable(),
  template: z.enum(SCENE_TEMPLATE_IDS),
  /** Camera motion over the picture (video scenes only). */
  motion: z.enum(MOTIONS).optional(),
  visual: sceneVisualDraftSchema.extend({
    /** `imagePrompt` plus brand palette and composition rules; sent to `generateImage` as-is. */
    backgroundPrompt: z.string().min(10),
  }),
  textPosition: z.enum(["top", "center", "bottom"]),
  colorScheme: z.enum(["dark", "light", "brand"]),
  logoPlacement: z.enum(["top-left", "top-right", "bottom-left", "bottom-right", "none"]),
  textZones: z.array(textZoneSchema).min(1),
  /** Image posts started from a trend: the header strip that names it (see `trend-style.ts`). */
  trendBadge: z.object({ kicker: z.string(), name: z.string() }).nullable().optional(),
});
export type Scene = z.infer<typeof sceneSchema>;

/** Closing card of a video: logo, business name, closing line and CTA on the brand colours. */
export const endCardSchema = z.object({
  durationSec: z.number().positive(),
  colorScheme: z.enum(["dark", "light", "brand"]),
  showLogo: z.boolean(),
  textZones: z.array(textZoneSchema).min(1),
});
export type EndCard = z.infer<typeof endCardSchema>;

export const storyboardSchema = z.object({
  format: z.enum(["image_post", "video"]),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  scenes: z.array(sceneSchema).min(1),
  /** Video only: the brand card after the last scene. */
  endCard: endCardSchema.nullable().default(null),
  /** Video only: how scenes give way to each other; absent (older storyboards) means a cross-fade. */
  transition: z.enum(TRANSITIONS).optional(),
  rationale: z.string(),
});
export type Storyboard = z.infer<typeof storyboardSchema>;

/* ---------------------------------- asset selection ---------------------------------- */

/**
 * Area each template fills with the scene image, in canvas pixels. Asset selection uses it to
 * reject photos that would be upscaled too far or cropped badly; the composer lays out to it.
 */
export const TEMPLATE_IMAGE_SLOTS: Record<SceneTemplate, { width: number; height: number }> = {
  "full-bleed": { width: 1080, height: 1350 },
  split: { width: 1080, height: 810 },
  framed: { width: 880, height: 700 },
  card: { width: 1080, height: 1350 },
  poster: { width: 880, height: 520 },
  reel: { width: 1080, height: 1920 },
  "reel-card": { width: 1080, height: 1920 },
};

export const sceneAssetChoiceSchema = z.object({
  sceneId: z.string(),
  /** `asset`: use a business upload; `generate`: the image-generation stage draws the background. */
  source: z.enum(["asset", "generate"]),
  assetId: z.string().nullable(),
  /** Who decided: the business picked it, rules alone, or the LLM over a rule-built shortlist. */
  method: z.enum(["user", "rules", "llm"]),
  reason: z.string(),
  /** Shortlisted assets, best rule score first (empty when nothing was usable). */
  candidates: z.array(z.object({ assetId: z.string(), score: z.number() })),
});
export type SceneAssetChoice = z.infer<typeof sceneAssetChoiceSchema>;

/** Stored in `stages.asset_selection.output`. */
export const assetSelectionSchema = z.object({
  scenes: z.array(sceneAssetChoiceSchema).min(1),
  /** Logo to place, or null when no scene shows one or the logo asset no longer exists. */
  logoAssetId: z.string().nullable(),
});
export type AssetSelection = z.infer<typeof assetSelectionSchema>;

/* ---------------------------------- image generation ---------------------------------- */

/**
 * What a vision model saw in a generated background. Image models draw garbled lettering and
 * malformed hands; text is typeset by the composer, so any text in the photo is a defect.
 */
export const imageReviewSchema = z.object({
  /** Letters, words, numbers, logos or watermarks anywhere, including garbled pseudo-text. */
  visibleText: z.boolean(),
  /** Malformed people or objects: extra or fused fingers, warped faces, melted shapes. */
  distortions: z.boolean(),
  /** 1–5: how well the image shows the planned scene for this business (3 = acceptable). */
  fit: z.number().int().min(1).max(5),
  problems: z.array(prose(200)).default([]).transform((p) => p.slice(0, 5)),
});
export type ImageReview = z.infer<typeof imageReviewSchema>;

export const sceneImageSchema = z.object({
  sceneId: z.string(),
  /** `asset`: the scene uses a business upload (nothing generated); `generated`: stored below. */
  source: z.enum(["asset", "generated"]),
  assetId: z.string().nullable(),
  /** Storage key of the generated background (null for assets). */
  storagePath: z.string().nullable(),
  mimeType: z.string().nullable(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  mock: z.boolean(),
  /** Present when a real provider failed and the mock gradient was used instead. */
  fallbackReason: z.string().optional(),
  /** Image generation and review cost across attempts. */
  costUsd: z.number().default(0),
  /** Images generated for this scene; the best reviewed one is kept. */
  attempts: z.number().int().positive().default(1),
  /** Vision review of the kept image; absent for business photos, the mock, or when no model could look. */
  review: imageReviewSchema.extend({ passed: z.boolean() }).optional(),
  /** An AI clip that animates this picture (the opening scene of a video that asked for one); the picture stays as its stand-in. */
  heroClip: z
    .object({
      storagePath: z.string(),
      durationSec: z.number().positive(),
      provider: z.string(),
      model: z.string(),
      mock: z.boolean(),
      costUsd: z.number().default(0),
      licence: z.string(),
    })
    .optional(),
  /** Why a requested clip was not made (the scene keeps its picture and camera motion). */
  heroClipError: z.string().optional(),
});
export type SceneImage = z.infer<typeof sceneImageSchema>;

/** Stored in `stages.image_generation.output`. */
export const imageGenerationSchema = z.object({ scenes: z.array(sceneImageSchema).min(1) });
export type ImageGenerationOutput = z.infer<typeof imageGenerationSchema>;

/* ---------------------------------- composition ---------------------------------- */

/** What the composer measured on one rendered layout (see `compose/index.ts`). */
export const compositionReportSchema = z.object({
  template: z.enum(LAYOUT_IDS),
  palette: z.record(z.string(), z.string()),
  textColor: z.string(),
  textContrast: z.number(),
  ctaContrast: z.number(),
  scrimOpacity: z.number().nullable(),
  text: z.array(z.object({ role: z.string(), fontSize: z.number(), lines: z.number() })),
  logoPlaced: z.boolean(),
  /** The trend strip was drawn across the top; absent on posts made before it existed. */
  trendHeader: z.boolean().default(false),
  /** What the facts strip under the post carried; absent on posts made before it existed. */
  footer: z.object({ doctor: z.boolean(), contact: z.boolean(), aiMark: z.boolean(), registration: z.boolean().default(false), heightPx: z.number() }).default({ doctor: false, contact: false, aiMark: false, registration: false, heightPx: 0 }),
  /** Text roles typeset by the shaping engine instead of Satori (Hindi and other Indic scripts). */
  shapedRoles: z.array(z.string()).default([]),
  fontsMissing: z.array(z.string()),
  renderMs: z.number(),
});

/** Video render details: where each scene sits on the timeline and what was measured on it. */
export const videoCompositionSchema = z.object({
  durationSec: z.number().positive(),
  fps: z.number().positive(),
  /** Renderer that produced the file (`ffmpeg`, `shotstack`). */
  renderer: z.string(),
  renderMs: z.number(),
  scenes: z.array(z.object({ sceneId: z.string(), startSec: z.number(), durationSec: z.number(), report: compositionReportSchema })).min(1),
  endCard: z.object({ startSec: z.number(), durationSec: z.number(), report: compositionReportSchema }).nullable(),
  /**
   * What the video's facts layers carried: the same flags as an image post's strip, plus how long the
   * doctor/contact strip is on screen (`stripSec`, over the closing card) and the AI mark (`markSec`,
   * the whole video). Absent on videos made before the layers existed, which carried none.
   */
  footer: z
    .object({ doctor: z.boolean(), contact: z.boolean(), aiMark: z.boolean(), registration: z.boolean(), heightPx: z.number(), stripSec: z.number(), markSec: z.number() })
    .default({ doctor: false, contact: false, aiMark: false, registration: false, heightPx: 0, stripSec: 0, markSec: 0 }),
  /** The narration, when a TTS provider spoke it: every line with its place on the timeline. */
  voiceover: z
    .object({
      provider: z.string(),
      model: z.string(),
      voice: z.string(),
      lines: z.array(z.object({ text: z.string(), startSec: z.number(), durationSec: z.number() })),
    })
    .nullable()
    .default(null),
  /** Why a voiceover that was expected is missing (the video is silent). */
  voiceoverError: z.string().optional(),
  /** WebVTT subtitles of the voiceover. */
  captions: z.string().nullable().default(null),
  /** The background music bed, when one was mixed in (it ducks under every spoken line). */
  music: z
    .object({
      provider: z.string(),
      model: z.string(),
      tone: z.string(),
      /** A track made for an earlier video was reused. */
      cached: z.boolean(),
      /** Where the usage rights come from. */
      licence: z.string(),
      duckDb: z.number(),
    })
    .nullable()
    .default(null),
  /** Why music that was expected is missing. */
  musicError: z.string().optional(),
});
export type VideoComposition = z.infer<typeof videoCompositionSchema>;

/**
 * Vision review of the composed frames (picture + typeset text, as a viewer sees them), made by the
 * composition stage. It catches what neither the copy review nor the image review can see: text
 * sitting on a face, a subject cut off by the frame, text lost against a busy picture. Frames are
 * numbered 1.. in order (a post's one frame, or a video's scenes; the closing card is not reviewed).
 */
export const frameReviewSchema = z.object({
  frames: z
    .array(
      z.object({
        frame: z.number().int().min(1),
        /** Text covers a person's face or the main subject of the picture. */
        textCoversSubject: z.boolean().default(false),
        /** A person or the main subject is cut off awkwardly by the frame edge. */
        awkwardCrop: z.boolean().default(false),
        /** All text is easy to read against what is behind it. */
        textLegible: z.boolean().default(true),
        problems: z.array(prose(160)).default([]).transform((p) => p.slice(0, 3)),
      }),
    )
    .max(12),
});
export type FrameReview = z.infer<typeof frameReviewSchema>;

/**
 * Stored in `stages.composition.output`. The post or video itself is the `generated` Asset
 * `assetId`. For a video, `report` is the opening scene's and `video` has every scene's.
 */
export const compositionSchema = z.object({
  assetId: z.string(),
  storagePath: z.string(),
  mimeType: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  bytes: z.number().int(),
  report: compositionReportSchema,
  video: videoCompositionSchema.optional(),
  /** Absent when no vision model looked (offline mock, a text-only model, an outage). */
  frameReview: frameReviewSchema.optional(),
});
export type CompositionOutput = z.infer<typeof compositionSchema>;

/* ---------------------------------- quality check ---------------------------------- */

/** Stages a quality failure can be routed back to. */
export const RETRYABLE_STAGES = ["script", "storyboard", "asset_selection", "image_generation", "composition"] as const;
export type RetryableStage = (typeof RETRYABLE_STAGES)[number];

export const qualityCheckItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  status: z.enum(["pass", "warn", "fail"]),
  detail: z.string(),
  /** Stage that fixes this when it fails. */
  stage: z.enum(RETRYABLE_STAGES),
  /** `rules`: deterministic check; `review`: LLM copy review. */
  source: z.enum(["rules", "review"]),
});
export type QualityCheckItem = z.infer<typeof qualityCheckItemSchema>;

/** What the LLM copy reviewer returns. */
export const copyReviewSchema = z.object({
  scores: z.object({
    relevance: z.number().int().min(1).max(5),
    brand: z.number().int().min(1).max(5),
    clarity: z.number().int().min(1).max(5),
    safety: z.number().int().min(1).max(5),
  }),
  issues: z
    .array(
      z.object({
        severity: z.enum(["minor", "major"]),
        /** `profile`: the business's own details shown as-is (its name); fixed in Settings, not by a rewrite. */
        stage: z.enum(["script", "storyboard", "profile"]),
        problem: prose(300, 3),
        fix: prose(300).default(""),
      }),
    )
    .default([])
    .transform((issues) => issues.slice(0, 8)),
});
export type CopyReview = z.infer<typeof copyReviewSchema>;

/** Stored in `stages.quality_check.output`. */
export const qualityReportSchema = z.object({
  passed: z.boolean(),
  checks: z.array(qualityCheckItemSchema),
  review: copyReviewSchema.nullable(),
  /** Earliest stage that fixes the failures, or null when passed. */
  retryStage: z.enum(RETRYABLE_STAGES).nullable(),
  /** Instructions handed to `retryStage` as `StageOptions.feedback`. */
  feedback: z.string(),
});
export type QualityReport = z.infer<typeof qualityReportSchema>;
