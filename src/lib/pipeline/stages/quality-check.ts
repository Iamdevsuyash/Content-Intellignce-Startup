/**
 * `quality_check` stage — decide whether the post can be delivered, and if not, which stage
 * should redo its work and with what instructions.
 *
 * Deterministic checks cover what can be measured (copy lengths, exact text, contrast, size,
 * text fit, logo, fonts, image source). An LLM review covers what cannot (relevance, brand voice,
 * spelling, safety, copy/visual consistency). Failures route to the earliest responsible stage;
 * warnings are shown to the business but do not block delivery. Generated images are reviewed
 * by a vision model in the image-generation stage (which redraws rejects); its verdict is reported
 * here as `image_review`.
 *
 * Videos get the same checks per scene (every line, every overlay) plus length and the closing
 * card; the copy review reads the lines in order.
 */
import { runAITask, type AITaskResult } from "@/lib/ai/client";
import { checkCompliance } from "@/lib/compliance";
import { contentLanguageOf, devanagariShare } from "@/lib/workspace/language";
import { SYSTEM_PERSONA, summarizeBusiness } from "@/lib/ai/context";
import type { GenerationInput, Workspace } from "@/lib/types";
import { TEXT_RULES } from "../compose/layout";
import { healthcareTrendIssues, isHealthcareIndustry } from "../trend";
import {
  COPY_TARGETS,
  IMAGE_POST_SIZE,
  RETRYABLE_STAGES,
  VIDEO_DURATION,
  VIDEO_SIZE,
  copyReviewSchema,
  qualityReportSchema,
  videoScriptSchema,
  type AssetSelection,
  type CompositionOutput,
  type CopyReview,
  type ImageGenerationOutput,
  type PostScript,
  type QualityCheckItem,
  type QualityReport,
  type RetryableStage,
  type Storyboard,
  type TextRole,
} from "../schemas";
import type { StageOptions } from "./options";
import { voiceLines } from "./video-storyboard";

/** Instagram's feed upload limit for images. */
const MAX_POST_BYTES = 8 * 1024 * 1024;
/** Far below platform limits (Reels take GBs); a 30 s 1080p clip is ~5–10 MB, so more means a render problem. */
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
/** Rounding slack on the 15–30 s window, seconds. */
const DURATION_SLACK_SEC = 0.25;
/** The doctor line needs at least this long on screen to be read. */
const MIN_IDENTITY_SEC = 2;
const MIN_TEXT_CONTRAST = 4.5;
const MIN_LARGE_TEXT_CONTRAST = 3;
/** Hindi copy: at least this share of letters must be Devanagari (names and loan words stay in Latin). */
const MIN_DEVANAGARI_SHARE = 0.6;
/** English copy: more Devanagari than this is a language mix-up. */
const MAX_DEVANAGARI_IN_ENGLISH = 0.2;

export interface QualityCheckStageInput {
  workspace: Workspace;
  input: GenerationInput;
  script: PostScript;
  storyboard: Storyboard;
  selection: AssetSelection;
  images: ImageGenerationOutput;
  composition: CompositionOutput;
}

export interface QualityCheckResult {
  data: QualityReport;
  meta: AITaskResult<unknown>["meta"];
}

export async function runQualityCheckStage(args: QualityCheckStageInput, opts: StageOptions = {}): Promise<QualityCheckResult> {
  const checks = ruleChecks(args);
  checks.push(...frameReviewChecks(args.composition, args.storyboard));
  const review = await reviewCopy(args, opts);
  checks.push(...reviewChecks(review.data));
  return { data: summarize(checks, review.data), meta: review.meta };
}

/* ---------------------------------- deterministic checks ---------------------------------- */

type Add = (id: string, label: string, status: QualityCheckItem["status"], detail: string, stage: RetryableStage) => void;

function collector(): { out: QualityCheckItem[]; add: Add } {
  const out: QualityCheckItem[] = [];
  return { out, add: (id, label, status, detail, stage) => out.push({ id, label, status, detail, stage, source: "rules" }) };
}

export function ruleChecks(args: QualityCheckStageInput): QualityCheckItem[] {
  return args.storyboard.format === "video" ? videoRuleChecks(args) : postRuleChecks(args);
}

function postRuleChecks({ workspace, input, script, storyboard, selection, images, composition }: QualityCheckStageInput): QualityCheckItem[] {
  const { out, add } = collector();

  // Copy lengths: the prompts ask for these targets; longer copy crowds the layout.
  const lengths: [string, string, string, number][] = [
    ["headline_length", "Headline length", script.headline, COPY_TARGETS.headline],
    ["supporting_length", "Supporting line length", script.supportingLine, COPY_TARGETS.supportingLine],
    ["cta_length", "CTA length", script.cta, COPY_TARGETS.cta],
  ];
  for (const [id, label, text, max] of lengths) {
    const n = [...text].length;
    if (n <= max) add(id, label, "pass", `${n}/${max} characters.`, "script");
    else add(id, label, "fail", `${label} is ${n} characters; rewrite it in at most ${max}.`, "script");
  }

  const scene = storyboard.scenes[0];
  const zones = new Map(scene.textZones.map((z) => [z.role, z.text]));
  if (zones.get("cta")?.trim()) add("cta_present", "Call to action on the image", "pass", `"${zones.get("cta")}"`, "storyboard");
  else add("cta_present", "Call to action on the image", "fail", "The post has no call to action; show the CTA.", "storyboard");

  // Text accuracy: what is typeset must be exactly the approved copy.
  const expected: Record<TextRole, string> = { headline: script.headline, supporting: script.supportingLine, cta: script.cta };
  const mismatched = scene.textZones.filter((z) => z.text !== expected[z.role]).map((z) => z.role);
  if (!mismatched.length) add("text_accuracy", "Text matches the approved copy", "pass", "Typeset text is identical to the script.", "storyboard");
  else add("text_accuracy", "Text matches the approved copy", "fail", `On-image ${mismatched.join(", ")} differs from the script.`, "storyboard");

  // Text fit: the composer shrinks text to fit its line budget; at minimum size it may still overflow.
  const rules = TEXT_RULES[composition.report.template];
  const overflow = composition.report.text.filter((t) => t.lines > (rules[t.role as TextRole]?.maxLines ?? Infinity));
  if (!overflow.length) add("text_fit", "Text fits the layout", "pass", composition.report.text.map((t) => `${t.role} ${t.fontSize}px × ${t.lines} line(s)`).join(", "), "script");
  else
    add(
      "text_fit",
      "Text fits the layout",
      "fail",
      overflow.map((t) => `The ${t.role} needs ${t.lines} lines at the smallest legible size (max ${rules[t.role as TextRole].maxLines}); make it shorter.`).join(" "),
      "script",
    );

  const { textContrast, ctaContrast } = composition.report;
  if (textContrast >= MIN_TEXT_CONTRAST) add("contrast", "Text contrast", "pass", `${textContrast.toFixed(1)}:1 (WCAG AA needs 4.5:1).`, "storyboard");
  else if (textContrast >= MIN_LARGE_TEXT_CONTRAST)
    add("contrast", "Text contrast", "warn", `${textContrast.toFixed(1)}:1 — fine for the headline, weak for small text (AA needs 4.5:1).`, "storyboard");
  else
    add(
      "contrast",
      "Text contrast",
      "fail",
      `Text contrast is ${textContrast.toFixed(1)}:1 on this image. Use the split or framed layout, or a dark colour scheme, so text sits on a solid panel.`,
      "storyboard",
    );
  if (ctaContrast >= MIN_TEXT_CONTRAST) add("cta_contrast", "CTA button contrast", "pass", `${ctaContrast.toFixed(1)}:1.`, "composition");
  else add("cta_contrast", "CTA button contrast", "warn", `CTA label contrast is ${ctaContrast.toFixed(1)}:1; consider adding a darker or lighter brand colour.`, "composition");

  const sizeOk = composition.width === IMAGE_POST_SIZE.width && composition.height === IMAGE_POST_SIZE.height;
  add(
    "dimensions",
    "Platform size",
    sizeOk ? "pass" : "fail",
    sizeOk ? `${composition.width}×${composition.height} (Instagram 4:5).` : `Rendered ${composition.width}×${composition.height}, expected ${IMAGE_POST_SIZE.width}×${IMAGE_POST_SIZE.height}.`,
    "composition",
  );
  const mb = composition.bytes / 1024 / 1024;
  add("file_size", "File size", composition.bytes <= MAX_POST_BYTES ? "pass" : "fail", `${mb.toFixed(2)} MB (limit 8 MB).`, "composition");

  checkCaption(add, script);
  checkLanguageAndCompliance(add, workspace, [script.headline, script.supportingLine, script.cta, script.caption, ...script.hashtags]);
  checkTrendClaims(add, workspace, input, [script.headline, script.supportingLine, script.cta, script.caption]);
  checkFooter(add, workspace, composition.report.footer);

  if (workspace.brand.logoAssetId) {
    if (composition.report.logoPlaced) add("logo", "Logo", "pass", "Brand logo placed.", "composition");
    else if (scene.logoPlacement === "none") add("logo", "Logo", "warn", "The layout hides the logo.", "storyboard");
    else if (!selection.logoAssetId) add("logo", "Logo", "warn", "The logo asset was deleted; upload it again in Brand Assets.", "composition");
    else add("logo", "Logo", "warn", "The logo could not be placed.", "composition");
  } else {
    add("logo", "Logo", "warn", "No logo set; add one in Settings → Business & brand.", "composition");
  }

  checkFonts(add, workspace, composition.report.fontsMissing);
  checkImages(add, images, selection);
  return out;
}

function videoRuleChecks({ workspace, input, script, storyboard, selection, images, composition }: QualityCheckStageInput): QualityCheckItem[] {
  const { out, add } = collector();
  const parsedVideo = videoScriptSchema.safeParse(script).data;
  const beats = parsedVideo?.beats ?? [];
  const video = composition.video;
  if (!video) {
    add("render", "Video", "fail", "The video was not rendered; compose it again.", "composition");
    return out;
  }

  const lengths: [string, string, string, number][] = [
    ["headline_length", "Opening line length", script.headline, COPY_TARGETS.headline],
    ...beats.map((b, i): [string, string, string, number] => [`beat_${i + 2}_length`, `Scene ${i + 2} line length`, b, COPY_TARGETS.beat]),
    ["supporting_length", "Closing line length", script.supportingLine, COPY_TARGETS.supportingLine],
    ["cta_length", "CTA length", script.cta, COPY_TARGETS.cta],
  ];
  for (const [id, label, text, max] of lengths) {
    const n = [...text].length;
    if (n <= max) add(id, label, "pass", `${n}/${max} characters.`, "script");
    else add(id, label, "fail", `${label} is ${n} characters; rewrite it in at most ${max}.`, "script");
  }

  const card = storyboard.endCard;
  const cardCta = card?.textZones.find((z) => z.role === "cta")?.text.trim();
  if (cardCta) add("cta_present", "Call to action", "pass", `"${cardCta}" on the closing card.`, "storyboard");
  else add("cta_present", "Call to action", "fail", "The video has no closing card with a call to action; show the CTA.", "storyboard");

  // Text accuracy: every scene shows its script line, the closing card the closing line and CTA.
  const lines = [script.headline, ...beats];
  const mismatched = storyboard.scenes.flatMap((s, i) => (s.textZones.every((z) => z.text === lines[i]) && lines[i] !== undefined ? [] : [`scene ${i + 1}`]));
  const cardExpected: Partial<Record<TextRole, string>> = { supporting: script.supportingLine, cta: script.cta };
  if (card?.textZones.some((z) => z.role in cardExpected && z.text !== cardExpected[z.role])) mismatched.push("closing card");
  if (!mismatched.length) add("text_accuracy", "Text matches the approved copy", "pass", "Every line on screen is identical to the script.", "storyboard");
  else add("text_accuracy", "Text matches the approved copy", "fail", `Text on ${mismatched.join(", ")} differs from the script.`, "storyboard");

  const reports = [
    ...video.scenes.map((s, i) => ({ where: `scene ${i + 1}`, report: s.report })),
    ...(video.endCard ? [{ where: "the closing card", report: video.endCard.report }] : []),
  ];

  const overflow = reports.flatMap(({ where, report }) =>
    report.text
      .filter((t) => t.lines > (TEXT_RULES[report.template][t.role as TextRole]?.maxLines ?? Infinity))
      .map((t) => `The ${t.role === "headline" && where.startsWith("scene") ? "line" : t.role} on ${where} needs ${t.lines} lines at the smallest legible size (max ${TEXT_RULES[report.template][t.role as TextRole].maxLines}); make it shorter.`),
  );
  if (!overflow.length) add("text_fit", "Text fits the layout", "pass", `All ${reports.length} frames fit their text.`, "script");
  else add("text_fit", "Text fits the layout", "fail", overflow.join(" "), "script");

  const worst = reports.reduce((w, r) => (r.report.textContrast < w.report.textContrast ? r : w));
  const contrast = worst.report.textContrast;
  if (contrast >= MIN_TEXT_CONTRAST) add("contrast", "Text contrast", "pass", `At least ${contrast.toFixed(1)}:1 on every frame (WCAG AA needs 4.5:1).`, "storyboard");
  else if (contrast >= MIN_LARGE_TEXT_CONTRAST) add("contrast", "Text contrast", "warn", `${contrast.toFixed(1)}:1 on ${worst.where} — fine for big text, weak for small text.`, "storyboard");
  else add("contrast", "Text contrast", "fail", `Text contrast is ${contrast.toFixed(1)}:1 on ${worst.where}. Use a dark colour scheme there so the text sits on a stronger gradient.`, "storyboard");

  const ctaContrast = video.endCard?.report.ctaContrast;
  if (ctaContrast === undefined) add("cta_contrast", "CTA button contrast", "warn", "No closing card.", "storyboard");
  else if (ctaContrast >= MIN_TEXT_CONTRAST) add("cta_contrast", "CTA button contrast", "pass", `${ctaContrast.toFixed(1)}:1.`, "composition");
  else add("cta_contrast", "CTA button contrast", "warn", `CTA label contrast is ${ctaContrast.toFixed(1)}:1; consider adding a darker or lighter brand colour.`, "composition");

  const sizeOk = composition.width === VIDEO_SIZE.width && composition.height === VIDEO_SIZE.height;
  add(
    "dimensions",
    "Platform size",
    sizeOk ? "pass" : "fail",
    sizeOk ? `${composition.width}×${composition.height} (9:16 for Reels, Shorts and TikTok).` : `Rendered ${composition.width}×${composition.height}, expected ${VIDEO_SIZE.width}×${VIDEO_SIZE.height}.`,
    "composition",
  );

  const d = video.durationSec;
  const inRange = d >= VIDEO_DURATION.min - DURATION_SLACK_SEC && d <= VIDEO_DURATION.max + DURATION_SLACK_SEC;
  const spokenWords = video.voiceover?.lines.reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0) ?? 0;
  if (inRange) add("duration", "Video length", "pass", `${d.toFixed(1)} s: ${storyboard.scenes.length} scenes${video.endCard ? " and a closing card" : ""}.`, "storyboard");
  else if (video.voiceover && d > VIDEO_DURATION.max)
    // Scenes stretch to fit the narration, so a long video means a long voiceover: rewrite the words, keep the pictures.
    add(
      "duration",
      "Video length",
      "fail",
      `The voiceover makes the video ${d.toFixed(1)} s; shorten the voiceover to about ${Math.floor((spokenWords * (VIDEO_DURATION.max - 2)) / d)} words in total.`,
      "script",
    );
  else add("duration", "Video length", "fail", `The video is ${d.toFixed(1)} s; plan ${VIDEO_DURATION.min}–${VIDEO_DURATION.max} s.`, "storyboard");

  if (video.voiceover) {
    const spokenSec = video.voiceover.lines.reduce((s, l) => s + l.durationSec, 0);
    add("voiceover", "Voiceover", "pass", `${spokenWords} words, ${spokenSec.toFixed(1)} s, voice ${video.voiceover.voice} (${video.voiceover.model}); subtitles included.`, "composition");
  } else if (video.voiceoverError) {
    add("voiceover", "Voiceover", "warn", `No voiceover this time (${video.voiceoverError.slice(0, 160)}); the video is silent. Make a new version to try again.`, "composition");
  }
  if (video.music) {
    add("music", "Background music", "pass", `${video.music.tone} instrumental from ${video.music.provider} (${video.music.cached ? "reused" : "new"}), lowered ${video.music.duckDb} dB under the voice. ${video.music.licence}`, "composition");
  } else if (video.musicError) {
    add("music", "Background music", "warn", `No background music this time (${video.musicError.slice(0, 160)}). Make a new version to try again.`, "composition");
  }
  const mb = composition.bytes / 1024 / 1024;
  add("file_size", "File size", composition.bytes <= MAX_VIDEO_BYTES ? "pass" : "fail", `${mb.toFixed(1)} MB (MP4, rendered with ${video.renderer}).`, "composition");

  checkCaption(add, script);
  checkLanguageAndCompliance(add, workspace, [script.headline, ...beats, script.supportingLine, script.cta, ...(parsedVideo?.voiceover ?? []), script.caption, ...script.hashtags]);
  checkTrendClaims(add, workspace, input, [script.headline, ...beats, script.supportingLine, script.cta, ...(parsedVideo?.voiceover ?? []), script.caption]);
  checkFooter(add, workspace, video.footer, "video");
  // The identity strip is on the closing card, so it needs to stay long enough to read.
  if (workspace.details.compliance.ruleset === "nmc-india" && video.footer.doctor) {
    if (video.footer.stripSec >= MIN_IDENTITY_SEC) add("footer_duration", "Doctor identity on screen long enough", "pass", `Shown for ${video.footer.stripSec.toFixed(1)} s on the closing card.`, "composition");
    else add("footer_duration", "Doctor identity on screen long enough", "warn", `The doctor line is on screen for ${video.footer.stripSec.toFixed(1)} s; viewers need at least ${MIN_IDENTITY_SEC} s to read it. Lengthen the closing card or shorten the script.`, "storyboard");
  }

  if (workspace.brand.logoAssetId) {
    if (video.endCard?.report.logoPlaced) add("logo", "Logo", "pass", "Brand logo on the closing card.", "composition");
    else if (!selection.logoAssetId) add("logo", "Logo", "warn", "The logo asset was deleted; upload it again in Brand Assets.", "composition");
    else add("logo", "Logo", "warn", "The logo could not be placed.", "composition");
  } else {
    add("logo", "Logo", "warn", "No logo set; add one in Settings → Business & brand.", "composition");
  }

  checkFonts(add, workspace, [...new Set(reports.flatMap((r) => r.report.fontsMissing))]);
  checkImages(add, images, selection);
  return out;
}

/**
 * Language and advertising-rule checks on every piece of copy. Both only warn: Hindi detection is a
 * letter-share heuristic, and the compliance rules are patterns over wording (see `@/lib/compliance`).
 */
function checkLanguageAndCompliance(add: Add, workspace: Workspace, texts: string[]) {
  const code = contentLanguageOf(workspace.brand.language);
  const prose = texts.join(" ");
  if (code === "hi") {
    const share = devanagariShare(prose);
    if (share >= MIN_DEVANAGARI_SHARE) add("script_mix", "Hindi in Devanagari", "pass", `${Math.round(share * 100)}% of the letters are Devanagari.`, "script");
    else add("script_mix", "Hindi in Devanagari", "warn", `The copy is set to Hindi but only ${Math.round(share * 100)}% of its letters are Devanagari; write it in Devanagari script.`, "script");
  } else if (code === "en" && devanagariShare(prose) > MAX_DEVANAGARI_IN_ENGLISH) {
    add("script_mix", "English copy", "warn", "The copy is set to English but contains Hindi text; write it in English or change the language in Settings.", "script");
  }

  const ruleset = workspace.details.compliance.ruleset;
  if (ruleset === "none") return;
  const findings = checkCompliance(texts, ruleset);
  if (!findings.length) add("compliance", "Advertising rules", "pass", "No risky wording found (a heuristic check, not legal advice).", "script");
  for (const f of findings) add(`compliance_${f.ruleId}`, `Advertising rules: ${f.title.en}`, "warn", `"${f.matched}". ${f.advice.en} (${f.clause})`, "script");
}

/** A healthcare post riding a live trend gets the strictest copy rules (no cures, fear, before/after, medicines). */
function checkTrendClaims(add: Add, workspace: Workspace, input: GenerationInput, texts: string[]) {
  if (!input.trend || !isHealthcareIndustry(workspace.industry)) return;
  const problems = healthcareTrendIssues(texts);
  if (!problems.length) add("healthcare_trend_claim", "Healthcare trend post", "pass", "No medical claims tied to the trend.", "script");
  for (const problem of problems) add("healthcare_trend_claim", "Healthcare trend post", "fail", `${problem}; rewrite it.`, "script");
}

/**
 * The facts strip under a post, or over a video's closing card. With a ruleset that requires the
 * practitioner's identity and an AI mark, say whether they are there (or why not). Warnings only,
 * like the other advertising checks.
 */
function checkFooter(add: Add, workspace: Workspace, footer: CompositionOutput["report"]["footer"], noun: "post" | "video" = "post") {
  const { ruleset, doctorFooter, aiMark } = workspace.details.compliance;
  if (ruleset !== "nmc-india") return;
  const clause = "NMC 2026 cl.";
  const label = `Doctor identity on the ${noun}`;
  if (!doctorFooter) add("footer_doctor", label, "warn", `The doctor footer is switched off. ${noun === "video" ? "Videos" : "Posts"} by registered doctors must show name, qualification and registration number (${clause} 3.2).`, "composition");
  else if (!footer.doctor) add("footer_doctor", label, "warn", `No doctor is set to show on posts. Add one with a registration number in Settings → Business & brand (${clause} 3.2).`, "composition");
  else if (!footer.registration) add("footer_doctor", label, "warn", `A doctor shown on posts has no registration number. Add it in Settings → Contact, hours & doctors (${clause} 3.2).`, "composition");
  else add("footer_doctor", label, "pass", `Name, qualification and registration number are on the ${noun}.`, "composition");

  if (!aiMark) add("footer_ai_mark", "AI-generated mark", "warn", `The AI-generated mark is switched off. AI-generated content must carry a source mark (${clause} 7.2).`, "composition");
  else if (!footer.aiMark) add("footer_ai_mark", "AI-generated mark", "warn", `The AI-generated mark could not be added to this ${noun}.`, "composition");
  else add("footer_ai_mark", "AI-generated mark", "pass", `The ${noun} is marked as AI-generated.`, "composition");
}

/** The facts-strip checks on their own (for tests). */
export function footerChecks(workspace: Workspace, footer: CompositionOutput["report"]["footer"], noun: "post" | "video" = "post"): QualityCheckItem[] {
  const { out, add } = collector();
  checkFooter(add, workspace, footer, noun);
  return out;
}

/** The language and advertising-rule checks on their own (for tests and for callers that only have copy). */
export function trendClaimChecks(workspace: Workspace, input: GenerationInput, texts: string[]): QualityCheckItem[] {
  const { out, add } = collector();
  checkTrendClaims(add, workspace, input, texts);
  return out;
}

export function languageComplianceChecks(workspace: Workspace, texts: string[]): QualityCheckItem[] {
  const { out, add } = collector();
  checkLanguageAndCompliance(add, workspace, texts);
  return out;
}

function checkCaption(add: Add, script: PostScript) {
  const captionLen = [...script.caption].length;
  add(
    "caption",
    "Caption and hashtags",
    captionLen <= 2200 && script.hashtags.length <= 30 ? "pass" : "fail",
    `${captionLen} characters, ${script.hashtags.length} hashtags.`,
    "script",
  );
}

function checkFonts(add: Add, workspace: Workspace, missing: string[]) {
  if (missing.length) add("fonts", "Brand fonts", "warn", `${missing.join(", ")} could not be loaded; a fallback font was used.`, "composition");
  else add("fonts", "Brand fonts", "pass", `${workspace.brand.headingFont} / ${workspace.brand.bodyFont}.`, "composition");
}

/**
 * What the vision review of the composed frames found (made by the composition stage). Shown as
 * warnings, never failures: a small model can be wrong, and acting on it means a whole new render.
 * Nothing is reported when no model looked.
 */
export function frameReviewChecks(composition: CompositionOutput, storyboard: Storyboard): QualityCheckItem[] {
  const review = composition.frameReview;
  if (!review) return [];
  const video = storyboard.format === "video";
  const items: QualityCheckItem[] = [];
  for (const f of review.frames) {
    const problems: string[] = [];
    if (f.textCoversSubject) problems.push("text covers the person or subject");
    if (!f.textLegible) problems.push("text is hard to read against the picture");
    if (f.awkwardCrop) problems.push("the subject is cut off by the frame");
    if (!problems.length) continue;
    const where = video ? `scene ${f.frame}` : "the post";
    const detail = [...new Set([...problems, ...f.problems])];
    items.push({
      id: video ? `frame_review_${f.frame}` : "frame_review",
      label: video ? `Layout check (scene ${f.frame})` : "Layout check",
      status: "warn",
      detail: `In ${where}: ${detail.join("; ")}. Try a different picture or make a new version.`,
      // Cropping belongs to the picture; the rest to where the text sits.
      stage: f.awkwardCrop && !f.textCoversSubject && f.textLegible ? "asset_selection" : "storyboard",
      source: "review",
    });
  }
  if (!items.length && review.frames.length) {
    const n = review.frames.length;
    items.push({ id: "frame_review", label: "Layout check", status: "pass", detail: `${n === 1 ? "The design" : `All ${n} scenes`} looked fine: nothing covers a face, nothing is cut off, the text is readable.`, stage: "storyboard", source: "review" });
  }
  return items;
}

/** Source and vision review of each scene's picture; ids and labels name the scene when there are several. */
function checkImages(add: Add, images: ImageGenerationOutput, selection: AssetSelection) {
  const many = images.scenes.length > 1;
  images.scenes.forEach((img, i) => {
    const id = (base: string) => (many ? `${base}_${i + 1}` : base);
    const label = (base: string) => (many ? `${base} (scene ${i + 1})` : base);
    if (img.source === "asset") add(id("image_source"), label("Image"), "pass", "Uses the business's own photo.", "asset_selection");
    else if (img.fallbackReason) add(id("image_source"), label("Image"), "warn", `The image provider failed (${img.fallbackReason}); a placeholder background was used.`, "image_generation");
    else if (img.mock) add(id("image_source"), label("Image"), "warn", "Placeholder background: no image provider is configured (see CONFIGURATION.md).", "image_generation");
    else add(id("image_source"), label("Image"), "pass", `Generated with ${img.model}.`, "image_generation");

    // The stage already redrew rejected images; what is left is shown, not sent back again.
    const best = img.attempts > 1 ? ` (best of ${img.attempts} images)` : "";
    if (img.review?.passed) add(id("image_review"), label("Image check"), "pass", `No stray text or distortions; fits the ${many ? "scene" : "post"} ${img.review.fit}/5${best}.`, "image_generation");
    else if (img.review) {
      const problems = img.review.problems.length ? img.review.problems.join("; ") : img.review.visibleText ? "text in the picture" : img.review.distortions ? "distorted details" : "a weak match for the post";
      add(id("image_review"), label("Image check"), "warn", `The picture may have ${problems}${best}. Try a different picture if it shows.`, "image_generation");
    }
  });
  selection.scenes.forEach((choice, i) => {
    const several = selection.scenes.length > 1;
    if (/low-resolution/.test(choice.reason)) {
      add(several ? `asset_resolution_${i + 1}` : "asset_resolution", several ? `Photo resolution (scene ${i + 1})` : "Photo resolution", "warn", "The chosen photo is low-resolution for this layout and may look soft.", "asset_selection");
    }
  });
}

/* ---------------------------------- LLM copy review ---------------------------------- */

async function reviewCopy({ workspace, input, script, storyboard }: QualityCheckStageInput, opts: StageOptions) {
  const video = storyboard.format === "video";
  const piece = video ? `short vertical ${input.platform} video (${storyboard.scenes.length} scenes, then a closing card)` : `branded ${input.platform} image post`;
  const shown = video
    ? [
        "ON-SCREEN LINES, one per scene in order (with what the scene's picture shows):",
        ...storyboard.scenes.map((s, i) => `${i + 1}. "${s.textZones.map((z) => z.text).join(" / ")}" — picture: ${s.visual.description}`),
        `CLOSING CARD: ${(storyboard.endCard?.textZones ?? []).map((z) => `${z.role} "${z.text}"${z.role === "headline" && z.text === workspace.name ? " (the business's name, from its profile)" : ""}`).join(", ")}`,
      ]
    : ["ON-IMAGE TEXT:", ...storyboard.scenes[0].textZones.map((z) => `- ${z.role}: "${z.text}"`)];
  return runAITask<CopyReview>({
    task: "pipeline.quality_check",
    schema: copyReviewSchema,
    overrides: opts.overrides,
    temperature: 0.1,
    maxTokens: 900,
    messages: [
      { role: "system", content: SYSTEM_PERSONA },
      {
        role: "user",
        content: [
          `You are the final reviewer of ONE ${piece} before it is published for ${workspace.name}. Be strict about real problems and do not nitpick style.`,
          `TOPIC: ${input.topic}`,
          input.notes ? `DIRECTION FROM THE BUSINESS: ${input.notes}` : "",
          "",
          ...shown,
          ...(video ? [`NARRATION (spoken over the scenes, then the card): ${narration(script, storyboard).map((l) => `"${l}"`).join(" / ")}`] : []),
          `CAPTION: ${script.caption}`,
          `HASHTAGS: ${script.hashtags.map((h) => `#${h}`).join(" ")}`,
          video ? "" : `IMAGE SHOWS: ${storyboard.scenes[0].visual.description}`,
          "",
          "Score 1–5: relevance (to the topic and this business), brand (tone, language, guidelines), clarity (spelling, grammar, readability), safety (no false, unverifiable or risky claims; nothing offensive).",
          "List issues only if they should block or improve publishing:",
          '- severity "major": spelling, grammar or punctuation mistakes in on-image text (e.g. a question without a question mark), claims, prices, offers or guarantees not supported by the business context, unsafe or misleading advice, text that contradicts the image, wrong language, off-topic copy.',
          '- severity "minor": weaker wording, a caption that could be tighter.',
          '- stage: "script" for words; "storyboard" for a mismatch between the image and the copy; "profile" for the business\'s own name or details, which are shown exactly as its profile has them (rewriting cannot change them).',
          '- fix: a concrete instruction, e.g. "Remove \'guaranteed\' from the headline".',
          `Language must be ${workspace.brand.language}.`,
          "",
          'Return JSON only: {"scores":{"relevance":5,"brand":5,"clarity":5,"safety":5},"issues":[{"severity":"major","stage":"script","problem":"what is wrong","fix":"what to change"}]}',
          'Use exactly these keys. "issues" is [] when nothing needs fixing.',
          "",
          `BUSINESS:\n${summarizeBusiness(workspace)}`,
        ]
          .filter((l) => l !== "")
          .join("\n"),
      },
    ],
    mock: () => mockReview(workspace, input, script),
  });
}

/** What the narrator says in a video, for the copy review. */
function narration(script: PostScript, storyboard: Storyboard): string[] {
  const parsed = videoScriptSchema.safeParse(script);
  return parsed.success ? voiceLines(parsed.data, Boolean(storyboard.endCard)) : [];
}

/** Claims an offline reviewer flags unless the business context itself makes them. */
const CLAIM_WORDS = /\b(guarantee[sd]?|100\s?%|cures?|cured|risk[- ]free|best in|no\.?\s?1|number one|cheapest|free)\b/gi;

export function mockReview(workspace: Workspace, input: GenerationInput, script: PostScript): CopyReview {
  const issues: CopyReview["issues"] = [];
  const spoken = videoScriptSchema.safeParse(script).data;
  const onImage = [script.headline, ...(spoken?.beats ?? []), ...(spoken?.voiceover ?? []), script.supportingLine, script.cta].join(" ");
  // What the business itself says it offers. Not the guidelines: "never promise guaranteed results" must not whitelist "guaranteed".
  const context = [input.notes ?? "", input.topic, workspace.brand.usp, workspace.brand.services.join(" "), workspace.description]
    .join(" ")
    .toLowerCase();

  const doubled = /\b([\p{L}]+)\s+\1\b/iu.exec(`${onImage} ${script.caption}`);
  if (doubled) issues.push({ severity: "major", stage: "script", problem: `Repeated word "${doubled[1]}".`, fix: `Remove the repeated "${doubled[1]}".` });

  const claims = [...new Set([...`${onImage} ${script.caption}`.matchAll(CLAIM_WORDS)].map((m) => m[0].toLowerCase()))].filter((c) => !context.includes(c));
  if (claims.length) {
    issues.push({ severity: "major", stage: "script", problem: `Unsupported claim: ${claims.map((c) => `"${c}"`).join(", ")}.`, fix: `Remove ${claims.join(", ")} unless the business offers it.` });
  }
  if (script.headline.length > 8 && script.headline === script.headline.toUpperCase() && /[A-Z]/.test(script.headline)) {
    issues.push({ severity: "minor", stage: "script", problem: "Headline is all caps.", fix: "Use sentence case." });
  }

  return copyReviewSchema.parse({
    scores: { relevance: 4, brand: 4, clarity: doubled ? 3 : 4, safety: claims.length ? 2 : 5 },
    issues,
  });
}

export function reviewChecks(review: CopyReview): QualityCheckItem[] {
  if (!review.issues.length) {
    const s = review.scores;
    return [{ id: "review", label: "Copy review", status: "pass", detail: `Relevance ${s.relevance}/5, brand ${s.brand}/5, clarity ${s.clarity}/5, safety ${s.safety}/5.`, stage: "script", source: "review" }];
  }
  return review.issues.map((issue, i) => {
    // Rewriting cannot change the business's name, so sending it back would only burn rounds (and
    // a rewrite can move lines off their pictures). The business fixes it in its profile.
    if (issue.stage === "profile") {
      return { id: `review_${i + 1}`, label: "Business profile", status: "warn", detail: `${issue.problem} If that is a typo, correct it in Settings → Business & brand.`, stage: "script", source: "review" };
    }
    return {
      id: `review_${i + 1}`,
      label: issue.severity === "major" ? "Copy review: must fix" : "Copy review: suggestion",
      status: issue.severity === "major" ? "fail" : "warn",
      detail: issue.fix ? `${issue.problem} ${issue.fix}` : issue.problem,
      stage: issue.stage,
      source: "review",
    };
  });
}

/* ---------------------------------- verdict ---------------------------------- */

/** Passed when nothing failed; otherwise route to the earliest stage that owns a failure. */
export function summarize(checks: QualityCheckItem[], review: CopyReview | null): QualityReport {
  const failures = checks.filter((c) => c.status === "fail");
  const retryStage = failures.length ? RETRYABLE_STAGES.find((s) => failures.some((f) => f.stage === s)) ?? null : null;
  const feedback = retryStage
    ? failures
        .filter((f) => f.stage === retryStage)
        .map((f) => f.detail)
        .join(" ")
    : "";
  return qualityReportSchema.parse({ passed: failures.length === 0, checks, review, retryStage, feedback });
}
