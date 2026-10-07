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
 */
import { runAITask, type AITaskResult } from "@/lib/ai/client";
import { SYSTEM_PERSONA, summarizeBusiness } from "@/lib/ai/context";
import type { GenerationInput, Workspace } from "@/lib/types";
import { TEXT_RULES } from "../compose/layout";
import {
  COPY_TARGETS,
  IMAGE_POST_SIZE,
  RETRYABLE_STAGES,
  copyReviewSchema,
  qualityReportSchema,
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

/** Instagram's feed upload limit for images. */
const MAX_POST_BYTES = 8 * 1024 * 1024;
const MIN_TEXT_CONTRAST = 4.5;
const MIN_LARGE_TEXT_CONTRAST = 3;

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
  const review = await reviewCopy(args, opts);
  checks.push(...reviewChecks(review.data));
  return { data: summarize(checks, review.data), meta: review.meta };
}

/* ---------------------------------- deterministic checks ---------------------------------- */

export function ruleChecks({ workspace, script, storyboard, selection, images, composition }: QualityCheckStageInput): QualityCheckItem[] {
  const out: QualityCheckItem[] = [];
  const add = (id: string, label: string, status: QualityCheckItem["status"], detail: string, stage: RetryableStage) =>
    out.push({ id, label, status, detail, stage, source: "rules" });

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

  const captionLen = [...script.caption].length;
  add(
    "caption",
    "Caption and hashtags",
    captionLen <= 2200 && script.hashtags.length <= 30 ? "pass" : "fail",
    `${captionLen} characters, ${script.hashtags.length} hashtags.`,
    "script",
  );

  if (workspace.brand.logoAssetId) {
    if (composition.report.logoPlaced) add("logo", "Logo", "pass", "Brand logo placed.", "composition");
    else if (scene.logoPlacement === "none") add("logo", "Logo", "warn", "The layout hides the logo.", "storyboard");
    else if (!selection.logoAssetId) add("logo", "Logo", "warn", "The logo asset was deleted; upload it again in Brand Assets.", "composition");
    else add("logo", "Logo", "warn", "The logo could not be placed.", "composition");
  } else {
    add("logo", "Logo", "warn", "No logo set; add one in Settings → Business & brand.", "composition");
  }

  const missing = composition.report.fontsMissing;
  if (missing.length) add("fonts", "Brand fonts", "warn", `${missing.join(", ")} could not be loaded; a fallback font was used.`, "composition");
  else add("fonts", "Brand fonts", "pass", `${workspace.brand.headingFont} / ${workspace.brand.bodyFont}.`, "composition");

  for (const img of images.scenes) {
    if (img.source === "asset") add("image_source", "Image", "pass", "Uses the business's own photo.", "asset_selection");
    else if (img.fallbackReason) add("image_source", "Image", "warn", `The image provider failed (${img.fallbackReason}); a placeholder background was used.`, "image_generation");
    else if (img.mock) add("image_source", "Image", "warn", "Placeholder background: no image provider is configured (see CONFIGURATION.md).", "image_generation");
    else add("image_source", "Image", "pass", `Generated with ${img.model}.`, "image_generation");

    // The stage already redrew rejected images; what is left is shown, not sent back again.
    const best = img.attempts > 1 ? ` (best of ${img.attempts} images)` : "";
    if (img.review?.passed) add("image_review", "Image check", "pass", `No stray text or distortions; fits the post ${img.review.fit}/5${best}.`, "image_generation");
    else if (img.review) {
      const problems = img.review.problems.length ? img.review.problems.join("; ") : img.review.visibleText ? "text in the picture" : img.review.distortions ? "distorted details" : "a weak match for the post";
      add("image_review", "Image check", "warn", `The picture may have ${problems}${best}. Try a different picture if it shows.`, "image_generation");
    }
  }
  for (const choice of selection.scenes) {
    if (/low-resolution/.test(choice.reason)) add("asset_resolution", "Photo resolution", "warn", "The chosen photo is low-resolution for this layout and may look soft.", "asset_selection");
  }

  return out;
}

/* ---------------------------------- LLM copy review ---------------------------------- */

async function reviewCopy({ workspace, input, script, storyboard }: QualityCheckStageInput, opts: StageOptions) {
  const scene = storyboard.scenes[0];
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
          `You are the final reviewer of ONE branded ${input.platform} image post before it is published for ${workspace.name}. Be strict about real problems and do not nitpick style.`,
          `TOPIC: ${input.topic}`,
          input.notes ? `DIRECTION FROM THE BUSINESS: ${input.notes}` : "",
          "",
          "ON-IMAGE TEXT:",
          ...scene.textZones.map((z) => `- ${z.role}: "${z.text}"`),
          `CAPTION: ${script.caption}`,
          `HASHTAGS: ${script.hashtags.map((h) => `#${h}`).join(" ")}`,
          `IMAGE SHOWS: ${scene.visual.description}`,
          "",
          "Score 1–5: relevance (to the topic and this business), brand (tone, language, guidelines), clarity (spelling, grammar, readability), safety (no false, unverifiable or risky claims; nothing offensive).",
          "List issues only if they should block or improve publishing:",
          '- severity "major": spelling, grammar or punctuation mistakes in on-image text (e.g. a question without a question mark), claims, prices, offers or guarantees not supported by the business context, unsafe or misleading advice, text that contradicts the image, wrong language, off-topic copy.',
          '- severity "minor": weaker wording, a caption that could be tighter.',
          '- stage: "script" for words; "storyboard" for a mismatch between the image and the copy.',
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

/** Claims an offline reviewer flags unless the business context itself makes them. */
const CLAIM_WORDS = /\b(guarantee[sd]?|100\s?%|cures?|cured|risk[- ]free|best in|no\.?\s?1|number one|cheapest|free)\b/gi;

export function mockReview(workspace: Workspace, input: GenerationInput, script: PostScript): CopyReview {
  const issues: CopyReview["issues"] = [];
  const onImage = [script.headline, script.supportingLine, script.cta].join(" ");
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

function reviewChecks(review: CopyReview): QualityCheckItem[] {
  if (!review.issues.length) {
    const s = review.scores;
    return [{ id: "review", label: "Copy review", status: "pass", detail: `Relevance ${s.relevance}/5, brand ${s.brand}/5, clarity ${s.clarity}/5, safety ${s.safety}/5.`, stage: "script", source: "review" }];
  }
  return review.issues.map((issue, i) => ({
    id: `review_${i + 1}`,
    label: issue.severity === "major" ? "Copy review: must fix" : "Copy review: suggestion",
    status: issue.severity === "major" ? "fail" : "warn",
    detail: issue.fix ? `${issue.problem} ${issue.fix}` : issue.problem,
    stage: issue.stage,
    source: "review",
  }));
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
