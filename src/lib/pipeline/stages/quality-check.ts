/**
 * `quality_check` stage — validates the finished post before delivery and, on failure, names
 * the stage to re-run with feedback (copy problems → `script`, layout/visual → `storyboard`,
 * rendering → `composition`).
 *
 * Two layers:
 *  1. Deterministic checks (always run, no model): copy lengths against COPY_TARGETS, CTA
 *     present, no hashtags/emoji/URLs on the image, repeated words, risky claims, text contrast,
 *     canvas size.
 *  2. LLM review of the copy for business relevance, brand voice and guidelines, spelling,
 *     safety and script/visual consistency. Its mock passes, so offline runs rely on layer 1.
 */
import { z } from "zod";
import { runAITask } from "@/lib/ai/client";
import { summarizeBusiness } from "@/lib/ai/context";
import type { GenerationInput, Workspace } from "@/lib/types";
import { COPY_TARGETS, IMAGE_POST_SIZE, type PostScript, type Scene } from "../schemas";
import { healthcareTrendIssues, isHealthcareIndustry } from "../trend";
import type { StageOptions } from "./options";

export const QC_RETRY_STAGES = ["script", "storyboard", "composition"] as const;
export type QcRetryStage = (typeof QC_RETRY_STAGES)[number];

export const qcIssueSchema = z.object({
  severity: z.enum(["error", "warning"]),
  /** Stage that should fix it. */
  stage: z.enum(QC_RETRY_STAGES),
  check: z.string(),
  message: z.string(),
});
export type QcIssue = z.infer<typeof qcIssueSchema>;

export const qualityReportSchema = z.object({
  passed: z.boolean(),
  /** 0–100; errors cost 25, warnings 5. */
  score: z.number().min(0).max(100),
  issues: z.array(qcIssueSchema),
  /** Earliest stage that must re-run, or null when passed. */
  retryFrom: z.enum(QC_RETRY_STAGES).nullable(),
  /** Error messages for the retried stage's prompt. */
  feedback: z.string(),
  reviewedBy: z.enum(["rules", "rules+llm"]),
});
export type QualityReport = z.infer<typeof qualityReportSchema>;

export interface QualityCheckInput {
  workspace: Workspace;
  input: GenerationInput;
  script: PostScript;
  scene: Scene;
  composition: { width: number; height: number; contrast: number };
}

/** WCAG AA for large text. */
export const MIN_CONTRAST = 3;

const EMOJI = /\p{Extended_Pictographic}/u;
const URL_LIKE = /(https?:\/\/|www\.)\S+/i;
/** Claims that platforms and (for clinics) medical advertising rules treat as risky. */
const RISKY_CLAIMS = /\b(guarantee[ds]?|100\s?%|risk[- ]free|miracle|cure[sd]?|permanent(ly)? (fix|cure)|best in (the )?(city|town|india|world)|no side effects)\b/i;

export function deterministicChecks({ script, scene, composition, workspace, input }: QualityCheckInput): QcIssue[] {
  const issues: QcIssue[] = [];
  const add = (severity: QcIssue["severity"], stage: QcRetryStage, check: string, message: string) => issues.push({ severity, stage, check, message });
  const onImage = [script.headline, script.supportingLine, script.cta];

  if (script.headline.length > COPY_TARGETS.headline)
    add("error", "script", "headline_length", `Headline is ${script.headline.length} characters; keep it within ${COPY_TARGETS.headline}.`);
  if (script.supportingLine.length > COPY_TARGETS.supportingLine)
    add("error", "script", "supporting_length", `Supporting line is ${script.supportingLine.length} characters; keep it within ${COPY_TARGETS.supportingLine}.`);
  if (script.cta.length > COPY_TARGETS.cta) add("error", "script", "cta_length", `CTA is ${script.cta.length} characters; keep it within ${COPY_TARGETS.cta}.`);
  if (!scene.textZones.some((z) => z.role === "cta" && z.text.trim())) add("error", "storyboard", "cta_missing", "The post has no call to action on the image.");
  if (onImage.some((t) => /#\w/.test(t))) add("error", "script", "hashtag_on_image", "Hashtags belong in the caption, not on the image.");
  if (onImage.some((t) => EMOJI.test(t))) add("error", "script", "emoji_on_image", "Emoji do not render reliably on the image; remove them from headline, supporting line and CTA.");
  if (onImage.some((t) => URL_LIKE.test(t))) add("warning", "script", "url_on_image", "Links on images are not clickable; move the URL to the caption.");
  if (/\.\s*$/.test(script.headline)) add("warning", "script", "headline_full_stop", "Headlines read better without a trailing full stop.");

  const repeated = [...onImage, script.caption].map((t) => /\b(\w{2,})\s+\1\b/i.exec(t)?.[0]).find(Boolean);
  if (repeated) add("error", "script", "repeated_word", `Repeated word: "${repeated}".`);

  const risky = [...onImage, script.caption].map((t) => RISKY_CLAIMS.exec(t)?.[0]).find(Boolean);
  if (risky) {
    const regulated = /health|dental|clinic|medical|pharma|wellness|fitness/i.test(workspace.industry);
    add(regulated ? "error" : "warning", "script", "risky_claim", `Avoid unverifiable claims like "${risky}"${regulated ? " — healthcare advertising rules prohibit them" : ""}.`);
  }

  // A healthcare post riding a trend gets the strictest copy rules (no cures, fear, before/after, medicines).
  if (input.trend && isHealthcareIndustry(workspace.industry)) {
    for (const problem of healthcareTrendIssues([...onImage, script.caption])) add("error", "script", "healthcare_trend_claim", `Healthcare trend post: ${problem}.`);
  }

  const words = script.caption.split(/\s+/).filter(Boolean).length;
  if (words < 25) add("warning", "script", "caption_short", `Caption is only ${words} words; aim for 60–150.`);
  if (!script.caption.toLowerCase().includes(script.cta.toLowerCase().slice(0, 8)) && !/(book|call|dm|message|visit|order|link|save|share)/i.test(script.caption))
    add("warning", "script", "caption_cta", "The caption does not end with a call to action.");

  if (composition.width !== IMAGE_POST_SIZE.width || composition.height !== IMAGE_POST_SIZE.height)
    add("error", "composition", "dimensions", `Rendered ${composition.width}×${composition.height}, expected ${IMAGE_POST_SIZE.width}×${IMAGE_POST_SIZE.height}.`);
  if (composition.contrast < MIN_CONTRAST) add("error", "storyboard", "contrast", `Text contrast ${composition.contrast}:1 is below ${MIN_CONTRAST}:1; choose another colour scheme.`);
  return issues;
}

const llmReviewSchema = z.object({
  issues: z
    .array(
      z.object({
        severity: z.enum(["error", "warning"]),
        stage: z.enum(["script", "storyboard"]),
        check: z.string().trim().min(2).max(40),
        message: z.string().trim().min(5).max(300),
      }),
    )
    .max(8),
});

const STAGE_ORDER: QcRetryStage[] = ["script", "storyboard", "composition"];

export function buildReport(issues: QcIssue[], reviewedBy: QualityReport["reviewedBy"]): QualityReport {
  const errors = issues.filter((i) => i.severity === "error");
  const score = Math.max(0, 100 - errors.length * 25 - (issues.length - errors.length) * 5);
  const retryFrom = errors.length ? STAGE_ORDER.find((s) => errors.some((e) => e.stage === s)) ?? null : null;
  return {
    passed: errors.length === 0,
    score,
    issues,
    retryFrom,
    feedback: errors.map((e) => e.message).join(" "),
    reviewedBy,
  };
}

export async function runQualityCheckStage(args: QualityCheckInput, opts: StageOptions = {}) {
  const issues = deterministicChecks(args);
  const { workspace, input, script, scene } = args;

  const review = await runAITask({
    task: "pipeline.quality_check",
    schema: llmReviewSchema,
    overrides: opts.overrides,
    temperature: 0.1,
    maxTokens: 700,
    messages: [
      {
        role: "system",
        content: "You are a meticulous brand editor and compliance reviewer for social media posts of small businesses and clinics in India. You only flag real problems.",
      },
      {
        role: "user",
        content: [
          "Review this branded image post before it is published.",
          `TOPIC: ${input.topic}${input.notes ? ` (direction: ${input.notes})` : ""}`,
          `ON-IMAGE TEXT: headline "${script.headline}" | supporting "${script.supportingLine}" | CTA "${script.cta}"`,
          `CAPTION: ${script.caption}`,
          `HASHTAGS: ${script.hashtags.map((h) => `#${h}`).join(" ")}`,
          `VISUAL: ${scene.visual.description} (layout ${scene.template})`,
          "",
          "Flag only: off-topic or irrelevant to this business; tone or wording that breaks the brand voice or guidelines; spelling or grammar mistakes; misleading, unsafe or non-compliant claims (especially medical); a visual that contradicts the text; text not in the brand language.",
          'Use stage "script" for copy problems and "storyboard" for visual problems. severity "error" only when the post should not be published as is.',
          'Return JSON only: {"issues":[{"severity":"error|warning","stage":"script|storyboard","check":"short_snake_case","message":"what to fix"}]} — an empty list when it is good.',
          "",
          summarizeBusiness(workspace),
        ].join("\n"),
      },
    ],
    mock: () => ({ issues: [] }),
  });

  const all = [...issues, ...review.data.issues];
  return { data: buildReport(all, review.meta.mock ? "rules" : "rules+llm"), meta: review.meta };
}
