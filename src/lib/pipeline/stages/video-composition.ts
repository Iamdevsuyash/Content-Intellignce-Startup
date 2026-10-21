/**
 * `composition` stage for a short video — typeset every scene with the composer (as transparent
 * overlays, so words stay crisp while the picture moves underneath), build the closing brand card,
 * speak the voiceover (when a TTS provider is configured) and time the scenes to it, then hand the
 * timeline to the configured renderer (`@/lib/video`). The MP4 is saved as a `generated` Asset;
 * WebVTT subtitles of the voiceover are kept in the stage output.
 *
 * All creative decisions were made upstream; the renderer only executes the timeline.
 */
import type { AIRequestOverrides } from "@/lib/ai/config";
import { resolveSpeechConfig } from "@/lib/ai/speech";
import { readAssetBytes, saveGeneratedAsset } from "@/lib/assets/service";
import { getRepository } from "@/lib/data";
import { getStorage } from "@/lib/storage";
import { DEFAULT_MUSIC_BED, mixMusicBed } from "@/lib/audio/music-bed";
import { durationOf, encodeWav, levelSpeech, mixAt } from "@/lib/audio/wav";
import type { Asset, Tone, Workspace } from "@/lib/types";
import { OVERLAY_FADE_SEC, buildWebVtt, renderVideo, sceneStarts, timelineDuration, type TimelineClip, type TimelineLayer, type TimelineScene, type VideoTimeline } from "@/lib/video";
import { composeScene, type CompositionReport } from "../compose";
import { contrastRatio, parseHex, scenePalette, shade, toHex } from "../compose/colors";
import { buildFooter } from "../compose/footer";
import { renderVideoFacts } from "../compose/footer-layers";
import { gradientBackdrop, prepareMotionBackground } from "../compose/images";
import {
  VIDEO_FPS,
  VIDEO_TRANSITION_SEC,
  compositionSchema,
  videoScriptSchema,
  type AssetSelection,
  type CompositionOutput,
  type ImageGenerationOutput,
  type PostScript,
  type Storyboard,
} from "../schemas";
import { loadSceneImage } from "./composition";
import { generationFolder } from "./image-generation";
import { reviewComposedFrames, stillOfScene, type ReviewFrameInput } from "./frame-review";
import { prepareMusic } from "./music";
import { sceneLines, timingWithVoice, voiceLeadSec, voiceLines } from "./video-storyboard";
import { clearVoiceCache, prewarmVoiceover, speakVoiceover, type VoiceCache } from "./voiceover";

/** Narration track sample rate (what Gemini TTS produces). */
const NARRATION_RATE = 24_000;

/** Pictures are prepared this many times the frame size so slow zooms and pans stay sharp. */
const MOTION_SUPERSAMPLE = 2;
/** When a scene's text appears: just after the cross-fade into it settles. */
const OVERLAY_IN_SEC = 0.35;
/** The closing card's text appears this long after the card starts (see the card's timeline scene). */
const CARD_OVERLAY_IN_SEC = 0.3;

type VideoFooter = NonNullable<CompositionOutput["video"]>["footer"];

export interface VideoCompositionStageInput {
  workspace: Workspace;
  generationId: string;
  script: PostScript;
  storyboard: Storyboard;
  selection: AssetSelection;
  images: ImageGenerationOutput;
  /** Tone of this video (the request's, else the brand's); picks the narrator's voice. */
  tone: Tone;
  /** What the video is about, for the frame review (the headline when absent). */
  topic?: string;
  overrides?: AIRequestOverrides;
  /** Speak the voiceover (default). False keeps this video silent, e.g. when today's free narrations are used up. */
  narrate?: boolean;
  /** Epoch ms by which rendering has to be done; ffmpeg is stopped then instead of running into the host's time limit. */
  deadline?: number;
}

export interface VideoCompositionResult {
  output: CompositionOutput;
  renderer: string;
  costUsd: number;
}

/** What the narrator says in this video; empty for a script without voiceover (and for non-video scripts). */
export function narrationLines(script: PostScript, storyboard: Storyboard): string[] {
  const videoScript = videoScriptSchema.safeParse(script).data;
  return videoScript ? voiceLines(videoScript, Boolean(storyboard.endCard)) : [];
}

/** Spoken lines wait here between `prewarmNarration` (while pictures are drawn) and composition. */
const voiceCacheFor = (workspaceId: string, generationId: string): VoiceCache => ({ folder: generationFolder(workspaceId, generationId) });

/**
 * Speak the narration now, in parallel with the picture stage: it needs only the script, and
 * composition then finds the lines ready. Does nothing when this video is not narrated. Never throws.
 */
export async function prewarmNarration({ workspace, generationId, script, storyboard, tone, narrate = true }: Pick<VideoCompositionStageInput, "workspace" | "generationId" | "script" | "storyboard" | "tone" | "narrate">): Promise<void> {
  const lines = narrationLines(script, storyboard);
  if (!narrate || !lines.length || !resolveSpeechConfig()) return;
  await prewarmVoiceover(lines, tone, workspace.brand.voice, voiceCacheFor(workspace.id, generationId));
}

export async function runVideoCompositionStage({ workspace, generationId, script, storyboard, selection, images, tone, topic, overrides, narrate = true, deadline }: VideoCompositionStageInput): Promise<VideoCompositionResult> {
  const canvas = { width: storyboard.width, height: storyboard.height };
  const videoScript = videoScriptSchema.safeParse(script).data;
  const spoken = narrationLines(script, storyboard);
  const voiceCache = voiceCacheFor(workspace.id, generationId);
  // The voice is ready if the picture stage already spoke it; otherwise it is synthesized while the frames are composed.
  const voicePromise: ReturnType<typeof speakVoiceover> = !spoken.length
    ? Promise.resolve(null)
    : narrate
      ? speakVoiceover(spoken, tone, workspace.brand.voice, voiceCache)
      : Promise.resolve(resolveSpeechConfig() ? { error: "today's free voiceovers are used up and renew tomorrow" } : null);
  // So is the music, sized for the planned length (the voice may stretch scenes; the track is looped or cut to fit).
  const plannedSec = storyboard.scenes.reduce((sum, s) => sum + (s.durationSec ?? 4), 0) + (storyboard.endCard?.durationSec ?? 0);
  const musicPromise = workspace.brand.musicEnabled ? prepareMusic(tone, plannedSec) : Promise.resolve(null);
  // A deleted logo just means no logo on the closing card, not a failed video.
  const logo = selection.logoAssetId ? await readAssetBytes(workspace.id, selection.logoAssetId) : null;

  // The doctor/contact strip and the AI mark are typeset from the profile, like on a post, and ride in
  // the timeline as layers. The closing card is planned above the strip.
  const footer = buildFooter(workspace);
  const facts = footer ? await renderVideoFacts(footer, { canvas, brand: workspace.brand, cardScheme: storyboard.endCard?.colorScheme ?? "brand" }) : null;

  const timelineScenes: TimelineScene[] = [];
  const reports: CompositionReport[] = [];
  const stills: ReviewFrameInput[] = [];

  for (const [i, scene] of storyboard.scenes.entries()) {
    // A scene is a still picture, or one of the business's video clips: the clip's poster frame stands in for it here.
    const { picture, clip } = await loadSceneMedia(workspace, images, scene.id);
    const [overlay, background] = await Promise.all([
      composeScene({ scene, canvas, brand: workspace.brand, image: picture, logo, mode: "overlay" }),
      prepareMotionBackground(picture, canvas.width, canvas.height, scene.motion === "none" ? 1 : MOTION_SUPERSAMPLE),
    ]);
    reports.push(overlay.report);
    stills.push({ bytes: await stillOfScene(background.bytes, overlay.bytes, canvas), picture: scene.visual.description, text: scene.textZones.map((z) => z.text) });
    timelineScenes.push({
      id: scene.id,
      durationSec: scene.durationSec ?? 4,
      background: { ...background, mimeType: "image/jpeg" },
      // A clip plays from its start for as long as the scene lasts (it holds its last frame if it is shorter).
      clip,
      motion: scene.motion ?? "zoom-in",
      overlay: { bytes: overlay.bytes, mimeType: "image/png", width: overlay.width, height: overlay.height },
      // The opening line is there from the first frame: it is the hook, and platforms use that frame as the cover.
      overlayInSec: i === 0 ? 0 : OVERLAY_IN_SEC,
      overlayFadeSec: i === 0 ? 0 : OVERLAY_FADE_SEC,
    });
  }

  let endCardReport: CompositionReport | null = null;
  if (storyboard.endCard) {
    const card = storyboard.endCard;
    const palette = scenePalette(workspace.brand.colors, card.colorScheme);
    const overlay = await composeScene({
      scene: { template: "end-card", textZones: card.textZones, textPosition: "center", logoPlacement: card.showLogo ? "top-left" : "none", colorScheme: card.colorScheme },
      canvas,
      brand: workspace.brand,
      image: null,
      logo,
      mode: "overlay",
      reserveBottom: facts?.reserveBottom,
    });
    endCardReport = overlay.report;
    timelineScenes.push({
      id: "end-card",
      durationSec: card.durationSec,
      background: { bytes: await gradientBackdrop(palette.background, backdropEnd(palette.background, palette.text), canvas.width, canvas.height), mimeType: "image/jpeg", ...canvas },
      motion: "none",
      overlay: { bytes: overlay.bytes, mimeType: "image/png", width: overlay.width, height: overlay.height },
      overlayInSec: CARD_OVERLAY_IN_SEC,
      overlayFadeSec: OVERLAY_FADE_SEC,
    });
  }

  // Scenes are re-timed so every line can be spoken before the next cross-fade.
  const voice = await voicePromise;
  const clips = voice && "clips" in voice ? voice.clips : null;
  if (clips) await clearVoiceCache(spoken, tone, workspace.brand.voice, voiceCache);
  if (clips && videoScript) {
    const timing = timingWithVoice(sceneLines(videoScript), clips.map((c) => durationOf(c.audio)), Boolean(storyboard.endCard));
    timing.scenes.forEach((d, i) => (timelineScenes[i].durationSec = d));
    if (storyboard.endCard) timelineScenes[timelineScenes.length - 1].durationSec = timing.endCard;
  }

  const timeline: VideoTimeline = { ...canvas, fps: VIDEO_FPS, transitionSec: VIDEO_TRANSITION_SEC, transition: storyboard.transition, scenes: timelineScenes };
  const starts = sceneStarts(timeline);
  const layers = factsLayers(facts, timeline, starts, Boolean(storyboard.endCard));
  if (layers.length) timeline.layers = layers;
  const placed = clips?.map((c, k) => ({ text: spoken[k], audio: c.audio, startSec: starts[k] + voiceLeadSec(k) })) ?? [];
  const music = await musicPromise;
  const bed = music && "bed" in music ? music.bed : null;
  if (clips || bed) {
    const duration = timelineDuration(timeline);
    const narration = clips ? levelSpeech(mixAt(placed, duration, NARRATION_RATE)) : null;
    // The music ducks under each spoken line; the result is still the one audio track the renderers play.
    const track = bed
      ? mixMusicBed(narration, bed.audio, placed.map((p) => ({ startSec: p.startSec, durationSec: durationOf(p.audio) })), duration, NARRATION_RATE)
      : narration!;
    timeline.audio = { bytes: encodeWav(track), mimeType: "audio/wav", durationSec: duration };
  }

  // A vision model checks the scenes while the video renders.
  const reviewing = reviewComposedFrames({ frames: stills, workspace, topic: topic ?? script.headline, kind: "video", overrides });

  const folder = generationFolder(workspace.id, generationId);
  const stamp = Date.now();
  const video = await renderVideo(timeline, { publishFolder: `${folder}/render-${stamp}`, deadline });

  const storagePath = `${folder}/video-${stamp}.mp4`;
  const asset = await saveGeneratedAsset(
    workspace.id,
    storagePath,
    { bytes: video.bytes, mimeType: video.mimeType, width: video.width, height: video.height },
    { description: script.altText, tags: ["video", ...script.hashtags.slice(0, 8)] },
  );

  const frames = await reviewing;
  const output = compositionSchema.parse({
    assetId: asset.id,
    storagePath,
    mimeType: video.mimeType,
    width: video.width,
    height: video.height,
    bytes: video.bytes.length,
    report: reports[0],
    ...(frames.review ? { frameReview: frames.review } : {}),
    video: {
      durationSec: video.durationSec,
      fps: timeline.fps,
      renderer: video.renderer,
      renderMs: video.renderMs,
      scenes: storyboard.scenes.map((s, i) => ({ sceneId: s.id, startSec: starts[i], durationSec: timelineScenes[i].durationSec, report: reports[i] })),
      footer: footerReport(facts, layers),
      endCard: endCardReport ? { startSec: starts[storyboard.scenes.length], durationSec: timelineScenes[storyboard.scenes.length].durationSec, report: endCardReport } : null,
      voiceover: clips
        ? {
            provider: clips[0].provider,
            model: clips[0].model,
            voice: clips[0].voice,
            lines: placed.map((p) => ({ text: p.text, startSec: round2(p.startSec), durationSec: round2(durationOf(p.audio)) })),
          }
        : null,
      ...(voice && "error" in voice ? { voiceoverError: voice.error } : {}),
      music: bed ? { provider: bed.provider, model: bed.model, tone: bed.tone, cached: bed.cached, licence: bed.licence, duckDb: DEFAULT_MUSIC_BED.duckDb } : null,
      ...(music && "error" in music ? { musicError: music.error } : {}),
      captions: clips ? buildWebVtt(placed.map((p) => ({ text: p.text, startSec: p.startSec, durationSec: durationOf(p.audio) }))) : null,
    },
  });
  const speechCost = clips?.reduce((s, c) => s + (c.costUsd ?? 0), 0) ?? 0;
  return { output, renderer: video.renderer, costUsd: video.costUsd + speechCost + (bed?.costUsd ?? 0) + frames.costUsd };
}

/**
 * The facts layers on the timeline: the AI mark for the whole video, and the doctor/contact strip from
 * when the closing card's text appears (or the last scene's, if there is no card) to the end.
 */
function factsLayers(facts: Awaited<ReturnType<typeof renderVideoFacts>> | null, timeline: VideoTimeline, starts: number[], hasCard: boolean): TimelineLayer[] {
  if (!facts) return [];
  const total = timelineDuration(timeline);
  const layers: TimelineLayer[] = [];
  if (facts.mark) layers.push({ id: "ai-mark", overlay: facts.mark, startSec: 0, durationSec: total, fadeSec: 0 });
  if (facts.strip) {
    const last = timeline.scenes.length - 1;
    const startSec = Math.min(total, starts[last] + (hasCard ? CARD_OVERLAY_IN_SEC : OVERLAY_IN_SEC));
    layers.push({ id: "facts-strip", overlay: facts.strip, startSec, durationSec: round2(total - startSec), fadeSec: OVERLAY_FADE_SEC });
  }
  return layers;
}

/** What the facts layers carried, for the composition report and quality check. */
function footerReport(facts: Awaited<ReturnType<typeof renderVideoFacts>> | null, layers: TimelineLayer[]): VideoFooter {
  const seconds = (id: string) => layers.find((l) => l.id === id)?.durationSec ?? 0;
  return { ...(facts?.has ?? { doctor: false, contact: false, aiMark: false, registration: false }), heightPx: facts?.strip?.heightPx ?? 0, stripSec: seconds("facts-strip"), markSec: seconds("ai-mark") };
}

/**
 * Bottom colour of the closing card's gradient: the background shaded away from the text colour,
 * so the gradient only ever adds contrast.
 */
function backdropEnd(background: string, text: string): string {
  const bg = parseHex(background)!;
  const darkText = contrastRatio(parseHex(text)!, [0, 0, 0]) < contrastRatio(parseHex(text)!, [255, 255, 255]);
  return toHex(shade(bg, darkText ? 0.12 : -0.22));
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/**
 * What fills a scene. A business video clip comes with its poster frame, which the text is designed
 * against (scrim, contrast) and which stands in if a renderer cannot open the clip; anything else
 * is the still picture `loadSceneImage` finds.
 */
async function loadSceneMedia(workspace: Workspace, images: ImageGenerationOutput, sceneId: string): Promise<{ picture: Uint8Array; clip: TimelineClip | null }> {
  const chosen = images.scenes.find((s) => s.sceneId === sceneId);
  if (chosen?.source === "asset" && chosen.assetId) {
    const asset: Asset | null = await (await getRepository()).getAsset(workspace.id, chosen.assetId);
    if (asset?.type === "video") {
      const poster = asset.posterPath ? await (await getStorage()).get(asset.posterPath) : null;
      if (!poster || !asset.durationSec) throw new Error("The chosen video clip has no poster frame; upload it again or re-run asset selection.");
      return { picture: poster, clip: { storagePath: asset.storagePath, durationSec: asset.durationSec, trimStartSec: 0 } };
    }
  }
  // An AI clip made for this scene plays over the picture it was made from (which stands in if a renderer cannot open it).
  if (chosen?.heroClip) return { picture: await loadSceneImage(workspace, images, sceneId), clip: { storagePath: chosen.heroClip.storagePath, durationSec: chosen.heroClip.durationSec, trimStartSec: 0 } };
  return { picture: await loadSceneImage(workspace, images, sceneId), clip: null };
}
