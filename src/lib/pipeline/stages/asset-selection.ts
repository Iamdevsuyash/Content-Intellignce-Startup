/**
 * `asset_selection` stage — decide, per scene, whether to use one of the business's own uploads
 * or to generate a background. Authentic assets are preferred when one fits.
 *
 * Rules do the cheap, certain parts: an asset the business picked is used as-is; assets that
 * are the wrong kind or too small for the layout are dropped; the rest are scored on type,
 * keyword overlap with the scene, crop fit and how often they were used before. The LLM only
 * judges the semantic fit of a short list, and is skipped when there is nothing to choose from.
 */
import { z } from "zod";
import { runAITask, type AITaskResult } from "@/lib/ai/client";
import { systemPersona } from "@/lib/ai/context";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/assets/upload";
import type { Asset, GenerationInput, Workspace } from "@/lib/types";
import {
  SCENE_ASSET_TYPES,
  TEMPLATE_IMAGE_SLOTS,
  assetSelectionSchema,
  type AssetSelection,
  type Scene,
  type SceneAssetChoice,
  type Storyboard,
} from "../schemas";
import type { StageOptions } from "./options";

/** Max upscale before a photo looks soft at the template's image size. */
const MAX_UPSCALE = 1.5;
/** Candidates shown to the LLM. */
const SHORTLIST_SIZE = 6;
/** A clip is cover-cropped to 9:16; a clip that keeps less than this of its frame (16:9 footage) would lose most of the shot. */
const MIN_CLIP_KEPT = 0.4;

export interface AssetSelectionStageInput {
  workspace: Workspace;
  input: GenerationInput;
  storyboard: Storyboard;
  /** The workspace's assets. */
  assets: Asset[];
}

export interface AssetSelectionResult {
  data: AssetSelection;
  /** LLM call metadata; null when rules decided every scene and no model was called. */
  meta: AITaskResult<unknown>["meta"] | null;
}

export async function runAssetSelectionStage(args: AssetSelectionStageInput, opts: StageOptions = {}): Promise<AssetSelectionResult> {
  const { workspace, input, storyboard, assets } = args;
  const used = new Set<string>(); // one asset per scene
  const scenes: SceneAssetChoice[] = [];
  let meta: AssetSelectionResult["meta"] = null;

  for (const [index, scene] of storyboard.scenes.entries()) {
    // Short videos can also use the business's own video clips as moving backgrounds.
    const clips = storyboard.format === "video";
    const ranked = rankAssets(scene, input, assets.filter((a) => !used.has(a.id)), clips);
    const candidates = ranked.shortlist.map((c) => ({ assetId: c.asset.id, score: c.score }));
    const base = { sceneId: scene.id, candidates };

    let choice: SceneAssetChoice;
    const picked = pickRequested(input, assets, used, clips);
    if (picked) {
      const fit = slotFit(picked, scene);
      const soft = fit.upscale > MAX_UPSCALE ? ` It is low-resolution for the ${scene.template} layout and may look soft.` : "";
      choice = { ...base, source: "asset", assetId: picked.id, method: "user", reason: `The business chose this ${picked.type}.${soft}` };
    } else if (!ranked.shortlist.length) {
      choice = { ...base, source: "generate", assetId: null, method: "rules", reason: ranked.emptyReason };
    } else {
      const piece = storyboard.format === "video" ? `scene ${index + 1} of ${storyboard.scenes.length} in a short ${input.platform} video` : `ONE branded ${input.platform} post`;
      const result = await chooseWithLLM(workspace, input, scene, piece, ranked.shortlist, opts);
      const prevLatency: number = meta?.latencyMs ?? 0;
      meta = { ...result.meta, latencyMs: prevLatency + result.meta.latencyMs };
      choice = { ...base, ...result.data, method: result.meta.mock ? "rules" : "llm" };
    }

    if (choice.assetId) used.add(choice.assetId);
    scenes.push(choice);
  }

  const logoId = workspace.brand.logoAssetId;
  const showsLogo = storyboard.scenes.some((s) => s.logoPlacement !== "none") || Boolean(storyboard.endCard?.showLogo);
  const logoAssetId = showsLogo && logoId && assets.some((a) => a.id === logoId) ? logoId : null;

  return { data: assetSelectionSchema.parse({ scenes, logoAssetId }), meta };
}

/* ---------------------------------- rules ---------------------------------- */

export interface RankedAsset {
  asset: Asset;
  score: number;
  /** Words shared with the scene; zero means only the type or crop speaks for it. */
  relevance: number;
}

/** An uploaded video clip that can play as a scene: known size and length, and a poster frame to design the text against. */
export function isSceneClip(a: Asset) {
  return a.source === "upload" && a.type === "video" && a.mimeType.startsWith("video/") && Boolean(a.width && a.height && a.posterPath && a.durationSec && a.durationSec >= 1);
}

/** Uploaded still images of a scene-suitable type with known dimensions; with `clips`, video clips too. */
export function isSceneAsset(a: Asset, clips = false) {
  if (clips && isSceneClip(a)) return true;
  return (
    a.source === "upload" &&
    (SCENE_ASSET_TYPES as readonly string[]).includes(a.type) &&
    (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(a.mimeType) &&
    Boolean(a.width && a.height)
  );
}

/** The first asset the business asked for that can fill a scene and is not used yet. */
function pickRequested(input: GenerationInput, assets: Asset[], used: Set<string>, clips: boolean) {
  for (const id of input.assetIds ?? []) {
    const a = assets.find((x) => x.id === id);
    if (a && !used.has(a.id) && isSceneAsset(a, clips)) return a;
  }
  return null;
}

/** How the asset covers the template's image slot: upscale factor and share of the image kept after cropping. */
export function slotFit(a: Asset, scene: Pick<Scene, "template">) {
  const slot = TEMPLATE_IMAGE_SLOTS[scene.template];
  const w = a.width ?? 0;
  const h = a.height ?? 0;
  if (!w || !h) return { upscale: Infinity, kept: 0 };
  const upscale = Math.max(slot.width / w, slot.height / h);
  const ratio = w / h / (slot.width / slot.height);
  return { upscale, kept: Math.min(ratio, 1 / ratio) };
}

/** Score scene-suitable assets; keep the best few that are sharp enough for the layout. */
export function rankAssets(scene: Scene, input: GenerationInput, assets: Asset[], clips = false): { shortlist: RankedAsset[]; emptyReason: string } {
  const sceneAssets = assets.filter((a) => isSceneAsset(a, clips));
  // Footage that would lose most of its frame to the 9:16 crop is left out; stills are cropped by attention instead.
  const sharp = sceneAssets.filter((a) => slotFit(a, scene).upscale <= MAX_UPSCALE && (a.type !== "video" || slotFit(a, scene).kept >= MIN_CLIP_KEPT));
  const query = keywords([scene.visual.description, input.topic, input.notes ?? ""].join(" "));

  const ranked = sharp
    .map((asset): RankedAsset => {
      const typeRank = scene.visual.preferredAssetTypes.indexOf(asset.type as (typeof SCENE_ASSET_TYPES)[number]);
      const tags = keywords(asset.tags.join(" "));
      const words = keywords(asset.description);
      let relevance = 0;
      for (const q of query) relevance += tags.has(q) ? 2 : words.has(q) ? 1 : 0;
      const { kept } = slotFit(asset, scene);
      const score =
        (typeRank >= 0 ? 3 - Math.min(typeRank, 2) : 0) +
        Math.min(relevance, 8) +
        (kept >= 0.75 ? 1 : kept < 0.5 ? -1 : 0) +
        // A clip that lasts the whole scene plays all the way through; a short one freezes on its last frame.
        (asset.type === "video" ? ((asset.durationSec ?? 0) >= (scene.durationSec ?? 4) ? 1 : -0.5) : 0) -
        0.5 * Math.min(asset.usageCount, 4);
      return { asset, score: Math.round(score * 10) / 10, relevance };
    })
    .sort((a, b) => b.score - a.score || a.asset.usageCount - b.asset.usageCount || a.asset.id.localeCompare(b.asset.id))
    .slice(0, SHORTLIST_SIZE);

  const emptyReason = !sceneAssets.length
    ? `No uploaded photos, product, team or marketing images${clips ? " or video clips" : ""}, so the background is generated.`
    : `None of the ${sceneAssets.length} uploaded image(s) is large enough for the ${scene.template} layout, so the background is generated.`;
  return { shortlist: ranked, emptyReason };
}

/**
 * Offline choice: the top-ranked asset when anything speaks for it (shared words with the scene,
 * or a type the storyboard asked for); otherwise generate.
 */
export function ruleChoice(scene: Scene, shortlist: RankedAsset[]): Pick<SceneAssetChoice, "source" | "assetId" | "reason"> {
  const top = shortlist[0];
  const typeFits = top && (scene.visual.preferredAssetTypes as string[]).includes(top.asset.type);
  if (top && (top.relevance > 0 || typeFits)) {
    const why = top.relevance > 0 ? "matches the scene" : `is a ${top.asset.type}, a type this layout asked for`;
    return { source: "asset", assetId: top.asset.id, reason: `Uses the business's own ${top.asset.type} — it ${why} and keeps the post authentic.` };
  }
  return { source: "generate", assetId: null, reason: "No uploaded image matches the scene, so the background is generated." };
}

const STOPWORDS = new Set(
  "the and for with from that this your our you are was were has have had but not all any can its into over under about than then them they their there what when where which while who why how out off too very just also more most some such only own same few each other shown business".split(" "),
);

/** Lower-cased content words of 3+ letters, with a naive plural strip so "gums" matches "gum". */
export function keywords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u)) {
    if (raw.length < 3 || STOPWORDS.has(raw)) continue;
    out.add(raw.length > 3 && raw.endsWith("s") && !raw.endsWith("ss") ? raw.slice(0, -1) : raw);
  }
  return out;
}

/* ---------------------------------- LLM ---------------------------------- */

/**
 * Ask the LLM to pick from the shortlist or generate. Assets get short keys (A1…) because models
 * garble long ids; an unknown key fails validation and falls back to `ruleChoice`.
 */
async function chooseWithLLM(workspace: Workspace, input: GenerationInput, scene: Scene, piece: string, shortlist: RankedAsset[], opts: StageOptions) {
  const keys = shortlist.map((_, i) => `A${i + 1}`);
  const schema = z.object({
    choice: z.enum(["generate", ...keys]),
    reason: z.string().trim().min(3).max(300),
  });

  const lines = shortlist.map((c, i) => {
    const a = c.asset;
    const orientation = a.width! > a.height! * 1.1 ? "landscape" : a.height! > a.width! * 1.1 ? "portrait" : "square";
    const tags = a.tags.length ? ` [${a.tags.join(", ")}]` : "";
    const uses = a.usageCount ? `, used in ${a.usageCount} earlier post(s)` : "";
    const kind = a.type === "video" ? `video clip of ${Math.round(a.durationSec ?? 0)} s` : a.type;
    return `- ${keys[i]}: ${kind}, ${orientation}${uses}: ${a.description || "no description"}${tags}`;
  });

  const result = await runAITask({
    task: "pipeline.asset_selection",
    tier: "fast",
    schema,
    overrides: opts.overrides,
    temperature: 0.2,
    maxTokens: 300,
    messages: [
      { role: "system", content: systemPersona(workspace) },
      {
        role: "user",
        content: [
          `Pick the image for ${piece} by ${workspace.name}, or decide to generate one.`,
          `TOPIC: ${input.topic}`,
          input.notes ? `EXTRA DIRECTION FROM THE BUSINESS: ${input.notes}` : "",
          `SCENE: ${scene.visual.description}`,
          `LAYOUT: ${scene.template}; text sits at the ${scene.textPosition}.`,
          "",
          "THE BUSINESS'S OWN IMAGES (already filtered for size, best rule match first):",
          ...lines,
          "",
          "Rules:",
          "- Prefer the business's own image: real photos build more trust than generated ones. Choose one if it plausibly illustrates the topic or the business behind it, even if it does not match the scene word for word.",
          '- Choose "generate" only if every image would confuse or contradict the topic (wrong subject, wrong season or offer, unrelated product).',
          "- Prefer images used in fewer earlier posts when they fit equally well.",
          opts.feedback ? `\nA previous choice was rejected. Fix this: ${opts.feedback}` : "",
          "",
          `Return JSON only: {"choice":"${keys[0]}","reason":"one sentence"}`,
        ]
          .filter((l) => l !== "")
          .join("\n"),
      },
    ],
    mock: () => {
      const rule = ruleChoice(scene, shortlist);
      const idx = shortlist.findIndex((c) => c.asset.id === rule.assetId);
      return { choice: idx >= 0 ? keys[idx] : "generate", reason: rule.reason };
    },
  });

  const idx = keys.indexOf(result.data.choice);
  const data: Pick<SceneAssetChoice, "source" | "assetId" | "reason"> =
    idx >= 0
      ? { source: "asset", assetId: shortlist[idx].asset.id, reason: result.data.reason }
      : { source: "generate", assetId: null, reason: result.data.reason };
  return { data, meta: result.meta };
}
