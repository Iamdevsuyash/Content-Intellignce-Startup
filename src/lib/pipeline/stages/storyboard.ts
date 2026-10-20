/**
 * `storyboard` stage — the visual plan: layout template, what the image shows, an image-model
 * prompt, text placement and logo placement. Stored as `scenes[]` so video can reuse the shape.
 *
 * The LLM chooses layout and visuals only. Text zones are filled from the script in code, so the
 * typeset words are always exactly the approved copy.
 */
import { runAITask, type AITaskResult } from "@/lib/ai/client";
import { SYSTEM_PERSONA, summarizeBusiness } from "@/lib/ai/context";
import type { Asset, GenerationInput, TrendBrief, Workspace } from "@/lib/types";
import {
  IMAGE_POST_SIZE,
  POST_TEMPLATES,
  SCENE_ASSET_TYPES,
  storyboardDraftSchema,
  storyboardSchema,
  type PostScript,
  type Scene,
  type Storyboard,
  type StoryboardDraft,
  type TextRole,
} from "../schemas";
import { capitalize, cityOf, industryPhrase, trendPromptLines } from "../text";
import { steerTemplate, trendBadge, trendLayoutLines, trendStyle } from "../trend-style";
import { isSceneClip } from "./asset-selection";
import type { StageOptions } from "./options";

/** Max asset descriptions listed in the prompt; enough to steer, cheap on tokens. */
const ASSET_PROMPT_LIMIT = 12;

export interface StoryboardStageInput {
  workspace: Workspace;
  input: GenerationInput;
  script: PostScript;
  /** The workspace's assets; only uploaded photos/products/team/marketing are considered. */
  assets: Asset[];
}

export async function runStoryboardStage(args: StoryboardStageInput, opts: StageOptions = {}): Promise<AITaskResult<Storyboard>> {
  const { workspace, input, script } = args;
  const assets = usableAssets(args.assets);
  const hasLogo = Boolean(workspace.brand.logoAssetId);

  const result = await runAITask<StoryboardDraft>({
    task: "pipeline.storyboard",
    schema: storyboardDraftSchema,
    overrides: opts.overrides,
    temperature: 0.6,
    maxTokens: 1000,
    messages: [
      { role: "system", content: SYSTEM_PERSONA },
      {
        role: "user",
        content: [
          `You are art-directing ONE branded single-image ${input.platform} post (${IMAGE_POST_SIZE.width}×${IMAGE_POST_SIZE.height}). The copy is final; plan the visual.`,
          `TOPIC: ${input.topic}`,
          input.notes ? `EXTRA DIRECTION FROM THE BUSINESS: ${input.notes}` : "",
          ...trendPromptLines(input.trend, { visual: true }),
          ...trendLayoutLines(input.trend),
          `COPY: headline "${script.headline}"; supporting line "${script.supportingLine}"; CTA "${script.cta}".`,
          "",
          "LAYOUT TEMPLATES:",
          ...Object.entries(POST_TEMPLATES).map(([id, d]) => `- ${id}: ${d}`),
          "",
          `BUSINESS ASSETS (authentic photos are preferred over generated images when one fits):\n${describeAssets(assets, input.assetIds)}`,
          `LOGO: ${hasLogo ? "available" : "none uploaded — use logoPlacement \"none\""}.`,
          "",
          "Rules:",
          "- visual.description: what the image shows in plain words (subject, setting, mood); used to match business assets.",
          `- visual.preferredAssetTypes: from ${SCENE_ASSET_TYPES.join(", ")}, best first.`,
          "- visual.imagePrompt: a scene a camera could capture, used if no asset fits: subject, setting, lighting, framing, style. Describe only what is seen: never repeat the topic or copy, quote words, or mention captions, slogans, text, signage, logos or watermarks (image models draw them as garbled lettering). No before/after medical imagery, blood or injuries. Prefer real-looking local people and places that suit the audience.",
          "- textPosition: where the text block sits so it does not cover the subject.",
          "- colorScheme: dark (light text on dark), light (dark text on light) or brand (brand colours).",
          "- textRoles: which copy to show, in reading order; include cta. Drop supporting if the post works better bolder.",
          "- Follow the brand guidelines.",
          opts.feedback ? `\nA previous version was rejected. Fix this: ${opts.feedback}` : "",
          "",
          'Return JSON only: {"scenes":[{"template":"","visual":{"description":"","preferredAssetTypes":[],"imagePrompt":""},"textPosition":"bottom","colorScheme":"brand","logoPlacement":"top-left","textRoles":["headline","supporting","cta"]}],"rationale":""}',
          "",
          `BUSINESS:\n${summarizeBusiness(workspace)}`,
        ]
          .filter((l) => l !== "")
          .join("\n"),
      },
    ],
    mock: () => mockStoryboardDraft(workspace, input, script, assets),
  });

  return { data: buildStoryboard(result.data, script, workspace, input.trend), meta: result.meta };
}

/* ---------------------------------- draft → storyboard ---------------------------------- */

/**
 * Turn the LLM draft into the stored storyboard: copy text from the script, guarantee a headline
 * and CTA, drop an empty supporting line, respect logo availability, and build the final image
 * prompt with the brand palette and composition rules.
 */
export function buildStoryboard(draft: StoryboardDraft, script: PostScript, workspace: Workspace, trend?: TrendBrief): Storyboard {
  const hasLogo = Boolean(workspace.brand.logoAssetId);

  const badge = trendBadge(trend);
  const scenes: Scene[] = draft.scenes.map((s, i) => {
    // A layout that is wrong for the trend (a loud poster on a solemn day) is corrected here, not trusted to the model.
    const template = steerTemplate(s.template, trend);
    return {
      id: `scene-${i + 1}`,
      durationSec: null,
      template,
      visual: { ...s.visual, backgroundPrompt: buildBackgroundPrompt({ ...s, template }, workspace, trend) },
      textPosition: s.textPosition,
      colorScheme: s.colorScheme,
      logoPlacement: hasLogo ? s.logoPlacement : "none",
      textZones: textZonesFor(s.textRoles, script),
      ...(badge ? { trendBadge: badge } : {}),
    };
  });

  return storyboardSchema.parse({ format: "image_post", ...IMAGE_POST_SIZE, scenes, rationale: draft.rationale });
}

/**
 * Re-typeset an existing storyboard with new copy (edited by the business, or rewritten after a
 * quality-check rejection) while keeping its layout and visuals, so no image is regenerated.
 */
export function applyScriptToStoryboard(storyboard: Storyboard, script: PostScript): Storyboard {
  return storyboardSchema.parse({
    ...storyboard,
    scenes: storyboard.scenes.map((s) => ({ ...s, textZones: textZonesFor(s.textZones.map((z) => z.role), script) })),
  });
}

/** Text zones in the requested order: empty copy dropped, headline and CTA always present. */
function textZonesFor(requested: TextRole[], script: PostScript): Scene["textZones"] {
  const textFor: Record<TextRole, string> = { headline: script.headline, supporting: script.supportingLine, cta: script.cta };
  let roles = [...new Set(requested)].filter((r) => textFor[r].trim());
  if (!roles.includes("headline")) roles = ["headline", ...roles];
  if (!roles.includes("cta")) roles = [...roles, "cta"];
  return roles.map((role) => ({ role, text: textFor[role] }));
}

/**
 * Final prompt for `generateImage`. Brand guidelines are not pasted in: they are free text with
 * negations ("never show…") that diffusion models tend to draw; the LLM already applied them.
 * Quote marks are dropped: image models render quoted phrases as (misspelt) lettering.
 */
export function buildBackgroundPrompt(scene: Pick<Scene, "template" | "textPosition"> & { visual: Pick<Scene["visual"], "imagePrompt"> }, workspace: Workspace, trend?: TrendBrief): string {
  const colors = workspace.brand.colors;
  const video = scene.template === "reel" || scene.template === "reel-card";
  // Layouts that put text over the picture (on a gradient or a card) need that area calm and clear of the subject.
  const calm = `Keep the ${scene.textPosition} third of the frame calm and low-detail for a text overlay; the subject sits away from it`;
  const space =
    video
      ? `${calm}, with room around the edges for a slow camera move.`
      : scene.template === "full-bleed" || scene.template === "card"
        ? `${calm}.`
        : "Clear, centred subject with breathing room around it.";
  const shape = video ? "Vertical 9:16" : scene.template === "poster" ? "Wide landscape 5:3" : "Vertical 4:5";
  return [
    scene.visual.imagePrompt.replace(/["“”«»]/g, "").replace(/[.\s]+$/, "") + ".",
    `${shape} composition. ${space}`,
    trend ? `Mood and setting for the occasion: ${trendStyle(trend).visualCue}.` : "",
    colors.length ? `Colour accents that harmonise with ${colors.slice(0, 3).join(", ")}.` : "",
    "Photorealistic, natural light, high detail, professional photography.",
    "No text, letters, words, numbers, signs, logos or watermarks anywhere in the image.",
  ]
    .filter(Boolean)
    .join(" ");
}

/* ---------------------------------- assets in the prompt ---------------------------------- */

/** Assets the storyboard may plan scenes around; a short video can also use video clips. */
export function usableAssets(assets: Asset[], clips = false) {
  const types = SCENE_ASSET_TYPES as readonly string[];
  return assets.filter((a) => a.source === "upload" && (types.includes(a.type) || (clips && isSceneClip(a))));
}

export function describeAssets(assets: Asset[], requestedIds: string[] = []): string {
  if (!assets.length) return "none uploaded — the image will be generated.";
  const requested = new Set(requestedIds);
  const ordered = [...assets].sort((a, b) => Number(requested.has(b.id)) - Number(requested.has(a.id)));
  const counts = [...SCENE_ASSET_TYPES, "video" as const].map((t) => [t, assets.filter((a) => a.type === t).length] as const)
    .filter(([, n]) => n > 0)
    .map(([t, n]) => `${n} ${t}`)
    .join(", ");
  const lines = ordered.slice(0, ASSET_PROMPT_LIMIT).map((a) => {
    const tags = a.tags.length ? ` [${a.tags.join(", ")}]` : "";
    return `- ${a.type === "video" ? `video clip (${Math.round(a.durationSec ?? 0)} s)` : a.type}${requested.has(a.id) ? " (chosen by the business — use it)" : ""}: ${a.description || "no description"}${tags}`;
  });
  return [`${counts}.`, ...lines].join("\n");
}

/* ---------------------------------- deterministic mock ---------------------------------- */

export function mockStoryboardDraft(workspace: Workspace, input: GenerationInput, script: PostScript, assets: Asset[]): StoryboardDraft {
  const city = cityOf(workspace.location);
  const industry = industryPhrase(workspace.industry);
  const requested = assets.filter((a) => input.assetIds?.includes(a.id));
  const productLed = ["restaurant", "ecommerce", "beauty"].includes(workspace.industry);
  const lead = requested[0] ?? assets.find((a) => a.type === (productLed ? "product" : "photo")) ?? assets[0];

  // Products read best framed; people and places full-bleed; generated backgrounds get a solid
  // text panel so readability never depends on what the image model draws.
  const own = lead ? (lead.type === "product" ? "framed" : "full-bleed") : "split";
  // With no business photo to fit, the trend's layout is the better start.
  const template = input.trend && !lead ? trendStyle(input.trend).templates[0] : own;
  const preferredAssetTypes: StoryboardDraft["scenes"][number]["visual"]["preferredAssetTypes"] = productLed
    ? ["product", "photo", "team"]
    : ["photo", "team", "product"];

  return storyboardDraftSchema.parse({
    scenes: [
      {
        template,
        visual: {
          description: `${capitalize(input.topic.trim())} — shown at ${workspace.name}, a ${industry} business in ${city}.`,
          preferredAssetTypes,
          // The topic is a theme, not words to show: quoted or caption-like phrases get drawn as lettering.
          imagePrompt: `Candid photo at a ${industry} business in ${workspace.location}, on the theme of ${input.topic.trim().replace(/["“”«»?!.]/g, "").toLowerCase()}${input.trend ? `, ${trendStyle(input.trend).visualCue}` : ""}: a friendly, real-looking local setting with one clear subject, soft window light, shallow depth of field, modern and clean`,
        },
        textPosition: "bottom",
        colorScheme: workspace.brand.colors.length ? "brand" : "dark",
        logoPlacement: workspace.brand.logoAssetId ? "top-left" : "none",
        textRoles: script.supportingLine ? ["headline", "supporting", "cta"] : ["headline", "cta"],
      },
    ],
    rationale: lead
      ? `Leads with the business's own ${lead.type} asset (${template} layout) to keep the post authentic.`
      : "No suitable business photo, so a generated background with a solid brand text panel keeps the copy readable.",
  });
}
