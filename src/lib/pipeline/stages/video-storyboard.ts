/**
 * `storyboard` stage for a short video — one scene per on-screen line (hook first, then each
 * beat), each with a picture plan and camera motion, followed by a closing brand card.
 *
 * The LLM plans pictures and motion only. Text comes from the script and timing from reading
 * speed, both in code, so every line is on screen long enough to read and the video always lands
 * inside the 15–30 s window.
 */
import { runAITask, type AITaskResult } from "@/lib/ai/client";
import { SYSTEM_PERSONA, summarizeBusiness } from "@/lib/ai/context";
import type { Asset, GenerationInput, Workspace } from "@/lib/types";
import {
  MOTIONS,
  SCENE_ASSET_TYPES,
  VIDEO_DURATION,
  VIDEO_SIZE,
  VIDEO_STYLES,
  VIDEO_TRANSITION_SEC,
  storyboardSchema,
  videoStoryboardDraftSchema,
  type EndCard,
  type Motion,
  type Scene,
  type Storyboard,
  type VideoScript,
  type VideoStoryboardDraft,
} from "../schemas";
import { capitalize, industryPhrase, trendPromptLines } from "../text";
import type { StageOptions } from "./options";
import { buildBackgroundPrompt, describeAssets, usableAssets } from "./storyboard";

/** Seconds per scene before reading time is added, and reading time per word. */
const SCENE_BASE_SEC = 1.8;
const SEC_PER_WORD = 0.3;
const SCENE_SEC = { min: 2.5, max: 6 } as const;
/** The closing card: logo, name, line and CTA. */
export const END_CARD_SEC = 3.5;
/** Planned total stays this far inside the 15–30 s window, so rounding never pushes it out. */
const DURATION_MARGIN_SEC = 1;

export interface VideoStoryboardStageInput {
  workspace: Workspace;
  input: GenerationInput;
  script: VideoScript;
  assets: Asset[];
}

export async function runVideoStoryboardStage(args: VideoStoryboardStageInput, opts: StageOptions = {}): Promise<AITaskResult<Storyboard>> {
  const { workspace, input, script } = args;
  const assets = usableAssets(args.assets, true);
  const lines = sceneLines(script);

  const result = await runAITask<VideoStoryboardDraft>({
    task: "pipeline.video_storyboard",
    schema: videoStoryboardDraftSchema,
    overrides: opts.overrides,
    temperature: 0.6,
    maxTokens: 1800,
    messages: [
      { role: "system", content: SYSTEM_PERSONA },
      {
        role: "user",
        content: [
          `You are art-directing ONE short vertical ${input.platform} video (${VIDEO_SIZE.width}×${VIDEO_SIZE.height}, ${VIDEO_DURATION.min}–${VIDEO_DURATION.max} seconds) for ${workspace.name}. The words are final; plan the picture behind each scene.`,
          `TOPIC: ${input.topic}`,
          input.notes ? `EXTRA DIRECTION FROM THE BUSINESS: ${input.notes}` : "",
          ...trendPromptLines(input.trend, { visual: true }),
          "",
          `SCENES (${lines.length}, in this order; each line is overlaid on its picture by a designer):`,
          ...lines.map((l, i) => `${i + 1}. "${l}"`),
          `A closing card with the logo, "${script.supportingLine || workspace.name}" and the button "${script.cta}" follows the last scene.`,
          "",
          `BUSINESS ASSETS (authentic photos are used for scenes they fit; plan scenes they could fill):\n${describeAssets(assets, input.assetIds)}`,
          "",
          "Rules:",
          `- Return exactly ${lines.length} scenes, in the order above.`,
          "- visual.description: what the picture shows in plain words (subject, setting, mood); used to match business assets.",
          `- visual.preferredAssetTypes: from ${SCENE_ASSET_TYPES.join(", ")}, best first.`,
          "- visual.imagePrompt: a shot a camera could capture, used if no asset fits: subject, setting, lighting, framing, style. Describe only what is seen: never repeat the topic or the on-screen lines, quote words, or mention captions, slogans, text, signage, logos or watermarks (image models draw them as garbled lettering). No before/after medical imagery, blood or injuries. Prefer real-looking local people and places that suit the audience.",
          "- Make the scenes one story: vary the shot (wide, medium, close-up detail) but keep the same place, people and light, so it feels filmed in one visit.",
          `- motion: one of ${MOTIONS.join(", ")}. zoom-in draws attention to a subject, zoom-out reveals a setting, pans suit wide shots. Vary it between scenes.`,
          "- textPosition: top, center or bottom — wherever the line does not cover the subject.",
          "- colorScheme: dark (light text on a dark gradient), light (dark text on a light gradient) or brand (brand-coloured gradient).",
          "- style: the look of the whole video, one of:",
          ...Object.entries(VIDEO_STYLES).map(([id, d]) => `  ${id}: ${d.description}`),
          "- endCardScheme: brand, dark or light for the closing card.",
          "- Follow the brand guidelines.",
          opts.feedback ? `\nA previous version was rejected. Fix this: ${opts.feedback}` : "",
          "",
          'Return JSON only: {"scenes":[{"visual":{"description":"","preferredAssetTypes":[],"imagePrompt":""},"motion":"zoom-in","textPosition":"bottom","colorScheme":"dark"}],"style":"classic","endCardScheme":"brand","rationale":""}',
          "",
          `BUSINESS:\n${summarizeBusiness(workspace)}`,
        ]
          .filter((l) => l !== "")
          .join("\n"),
      },
    ],
    mock: () => mockVideoStoryboardDraft(workspace, input, script, assets),
  });

  return { data: buildVideoStoryboard(result.data, script, workspace), meta: result.meta };
}

/** On-screen line of each scene: the hook, then one per beat. */
export function sceneLines(script: Pick<VideoScript, "headline" | "beats">): string[] {
  return [script.headline, ...script.beats];
}

/* ---------------------------------- draft → storyboard ---------------------------------- */

/**
 * The stored video storyboard: one scene per line in the draft's style (a short draft repeats its
 * last visual with a different motion), text from the script, timing from reading speed, and the closing card.
 */
export function buildVideoStoryboard(draft: VideoStoryboardDraft, script: VideoScript, workspace: Workspace): Storyboard {
  const lines = sceneLines(script);
  const timing = planVideoTiming(lines);
  const look = VIDEO_STYLES[draft.style];

  const scenes: Scene[] = lines.map((text, i) => {
    const d = draft.scenes[Math.min(i, draft.scenes.length - 1)];
    const reused = i >= draft.scenes.length;
    const motion: Motion = reused ? MOTIONS[i % 4] : d.motion;
    return {
      id: `scene-${i + 1}`,
      durationSec: timing.scenes[i],
      template: look.template,
      motion,
      visual: { ...d.visual, backgroundPrompt: buildBackgroundPrompt({ template: look.template, textPosition: d.textPosition, visual: d.visual }, workspace) },
      textPosition: d.textPosition,
      colorScheme: d.colorScheme,
      logoPlacement: "none",
      textZones: [{ role: "headline", text }],
    };
  });

  const endCard: EndCard = {
    durationSec: timing.endCard,
    colorScheme: draft.endCardScheme,
    showLogo: Boolean(workspace.brand.logoAssetId),
    textZones: endCardZones(workspace.name, script),
  };

  return storyboardSchema.parse({ format: "video", ...VIDEO_SIZE, scenes, endCard, transition: look.transition, rationale: draft.rationale });
}

/**
 * New copy on an existing video storyboard (edited by the business or rewritten after quality
 * check): same pictures and motion, new lines and timing. The line count must match the scenes.
 */
export function applyScriptToVideoStoryboard(storyboard: Storyboard, script: VideoScript): Storyboard {
  const lines = sceneLines(script);
  if (lines.length !== storyboard.scenes.length) {
    throw new Error(`The script has ${lines.length} scene lines but the storyboard has ${storyboard.scenes.length} scenes.`);
  }
  const timing = planVideoTiming(lines);
  const name = storyboard.endCard?.textZones.find((z) => z.role === "headline")?.text ?? "";
  return storyboardSchema.parse({
    ...storyboard,
    scenes: storyboard.scenes.map((s, i) => ({ ...s, durationSec: timing.scenes[i], textZones: [{ role: "headline", text: lines[i] }] })),
    endCard: storyboard.endCard ? { ...storyboard.endCard, durationSec: timing.endCard, textZones: endCardZones(name, script) } : null,
  });
}

/** Closing card text: business name, the closing line when there is one, and the CTA. */
function endCardZones(name: string, script: Pick<VideoScript, "supportingLine" | "cta">): EndCard["textZones"] {
  return [
    ...(name.trim() ? [{ role: "headline" as const, text: name.trim() }] : []),
    ...(script.supportingLine.trim() ? [{ role: "supporting" as const, text: script.supportingLine }] : []),
    { role: "cta" as const, text: script.cta },
  ];
}

/**
 * Seconds per scene from reading time (the hook gets a beat longer), then stretched or squeezed
 * so the whole video, cross-fades included, lands inside the 15–30 s window. Tenths of a second
 * are whole frames at 30 fps.
 */
export function planVideoTiming(lines: string[]): { scenes: number[]; endCard: number; totalSec: number } {
  let scenes = lines.map((l, i) => readingSeconds(l, i));
  const fixed = END_CARD_SEC - lines.length * VIDEO_TRANSITION_SEC; // n scenes + card → n cross-fades
  const total = () => scenes.reduce((s, d) => s + d, 0) + fixed;

  const low = VIDEO_DURATION.min + DURATION_MARGIN_SEC;
  const high = VIDEO_DURATION.max - DURATION_MARGIN_SEC;
  if (total() < low || total() > high) {
    const target = total() < low ? low : high;
    const factor = (target - fixed) / scenes.reduce((s, d) => s + d, 0);
    scenes = scenes.map((d) => d * factor);
  }
  scenes = scenes.map((d) => Math.round(d * 10) / 10);
  return { scenes, endCard: END_CARD_SEC, totalSec: Math.round(total() * 10) / 10 };
}

/** Seconds a viewer needs to read a scene's line (the hook, `index` 0, gets a beat longer). */
export function readingSeconds(line: string, index: number): number {
  const words = line.trim().split(/\s+/).filter(Boolean).length;
  return clamp(SCENE_BASE_SEC + words * SEC_PER_WORD + (index === 0 ? 0.5 : 0), SCENE_SEC.min, SCENE_SEC.max);
}

/* ---------------------------------- voiceover timing ---------------------------------- */

/** When the narrator starts within a scene: at once on the hook, once the cross-fade settles elsewhere. */
export function voiceLeadSec(index: number): number {
  return index === 0 ? 0.1 : VIDEO_TRANSITION_SEC * 0.6;
}
/** Breath between a line ending and the next scene's cross-fade starting. */
const VOICE_GAP_SEC = 0.15;
/** The closing card stays on screen this long after its line. */
const END_CARD_HOLD_SEC = 0.8;

/**
 * What the narrator says in each scene and on the closing card: the script's voiceover where it
 * has an entry, otherwise the scene's on-screen line, or the CTA for the card.
 */
export function voiceLines(script: Pick<VideoScript, "headline" | "beats" | "voiceover" | "cta">, withEndCard: boolean): string[] {
  const lines = sceneLines(script);
  const spoken = lines.map((line, i) => script.voiceover[i]?.trim() || line);
  return withEndCard ? [...spoken, script.voiceover[lines.length]?.trim() || script.cta] : spoken;
}

/**
 * After the business edits on-screen lines, the narrator says the edited line for those scenes
 * (and the new CTA on the card) instead of a voiceover written for the old words.
 */
export function syncVoiceover(before: VideoScript, after: VideoScript): VideoScript {
  if (!after.voiceover.length) return after;
  const old = sceneLines(before);
  const voiceover = [...after.voiceover];
  sceneLines(after).forEach((line, i) => {
    if (line !== old[i] && i < voiceover.length) voiceover[i] = line;
  });
  const card = old.length;
  if (after.cta !== before.cta && card < voiceover.length) voiceover[card] = `${after.cta}.`;
  return { ...after, voiceover };
}

/**
 * Scene lengths that fit the narration: each scene lasts long enough to read its line and to
 * speak its voiceover before the next cross-fade (the card holds a moment after its line), then
 * scenes are stretched if the video would be shorter than 16 s. A voiceover too long for 30 s is
 * left long; quality check sends it back to the script.
 */
export function timingWithVoice(lines: string[], voiceSec: number[], hasEndCard: boolean): { scenes: number[]; endCard: number; totalSec: number } {
  const up = (s: number) => Math.ceil(s * 10) / 10;
  let scenes = lines.map((l, i) => up(Math.max(readingSeconds(l, i), voiceLeadSec(i) + (voiceSec[i] ?? 0) + VIDEO_TRANSITION_SEC + VOICE_GAP_SEC)));
  const cardVoice = voiceSec[lines.length] ?? 0;
  const endCard = hasEndCard ? up(Math.max(END_CARD_SEC, voiceLeadSec(lines.length) + cardVoice + END_CARD_HOLD_SEC)) : 0;
  const fixed = endCard - (hasEndCard ? lines.length : lines.length - 1) * VIDEO_TRANSITION_SEC;
  const total = () => scenes.reduce((s, d) => s + d, 0) + fixed;
  const low = VIDEO_DURATION.min + DURATION_MARGIN_SEC;
  if (total() < low) {
    const factor = (low - fixed) / scenes.reduce((s, d) => s + d, 0);
    scenes = scenes.map((d) => up(d * factor));
  }
  return { scenes, endCard, totalSec: Math.round(total() * 10) / 10 };
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/* ---------------------------------- deterministic mock ---------------------------------- */

/** Shots that make a short visit to the business, one per scene. */
const MOCK_SHOTS = [
  "Candid wide shot inside a welcoming",
  "Close-up detail shot at a",
  "Friendly staff member helping a customer at a",
  "Happy customer at the counter of a",
  "Warm establishing shot of the entrance of a",
];

/** Look for the offline draft, from the tone alone: urgent copy gets hard wipes, lively copy quick slides. */
function mockStyle(tone: GenerationInput["tone"], workspace: Workspace): VideoStoryboardDraft["style"] {
  const t = tone ?? workspace.brand.tone;
  return t === "urgent" ? "bold" : t === "witty" || t === "inspiring" ? "dynamic" : "classic";
}

export function mockVideoStoryboardDraft(workspace: Workspace, input: GenerationInput, script: VideoScript, assets: Asset[]): VideoStoryboardDraft {
  const industry = industryPhrase(workspace.industry);
  const productLed = ["restaurant", "ecommerce", "beauty"].includes(workspace.industry);
  const preferredAssetTypes: VideoStoryboardDraft["scenes"][number]["visual"]["preferredAssetTypes"] = productLed ? ["product", "photo", "team"] : ["photo", "team", "product"];
  const theme = input.topic.trim().replace(/["“”«»?!.]/g, "").toLowerCase();

  return videoStoryboardDraftSchema.parse({
    scenes: sceneLines(script).map((line, i) => ({
      visual: {
        description: `${capitalize(line.replace(/[?!.]+$/, ""))} — at ${workspace.name}, a ${industry} business in ${workspace.location}.`,
        preferredAssetTypes,
        imagePrompt: `${MOCK_SHOTS[i % MOCK_SHOTS.length]} ${industry} business in ${workspace.location}, on the theme of ${theme}: real-looking local people, soft natural light, shallow depth of field, modern and clean`,
      },
      motion: MOTIONS[i % 4],
      textPosition: i === 0 ? "center" : "bottom",
      colorScheme: "dark",
    })),
    style: mockStyle(input.tone, workspace),
    endCardScheme: workspace.brand.colors.length ? "brand" : "dark",
    rationale: assets.length
      ? "A short visit to the business, using its own photos where they fit and generated shots for the rest."
      : "No business photos yet, so every scene is a generated shot of the same kind of place for a consistent look.",
  });
}
