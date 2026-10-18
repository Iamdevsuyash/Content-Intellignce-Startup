/**
 * Vision review of a generated background, run by the image-generation stage before the image is
 * kept. Image models draw garbled lettering and malformed hands, and copy-only quality checks
 * cannot see either; a vision-capable LLM (through the AI abstraction) can.
 *
 * Returns null when no model looked at the image (mock provider, a text-only model, an outage), so
 * callers keep the image and simply report it as unreviewed.
 */
import sharp from "sharp";
import { runAITask } from "@/lib/ai/client";
import type { AIRequestOverrides } from "@/lib/ai/config";
import type { Workspace } from "@/lib/types";
import { imageReviewSchema, type ImageReview, type Scene } from "../schemas";
import { cityOf, industryPhrase } from "../text";

/** Long side of the copy sent for review: enough to spot small lettering, cheap on tokens. */
const REVIEW_SIDE = 768;
/** Minimum `fit` for an image to be kept without another attempt. */
export const MIN_IMAGE_FIT = 3;

export interface ImageReviewInput {
  bytes: Uint8Array;
  scene: Scene;
  workspace: Workspace;
  topic: string;
  overrides?: AIRequestOverrides;
}

export interface ImageReviewResult {
  review: (ImageReview & { passed: boolean }) | null;
  costUsd: number;
}

export function imagePassed(r: ImageReview) {
  return !r.visibleText && !r.distortions && r.fit >= MIN_IMAGE_FIT;
}

export async function reviewGeneratedImage({ bytes, scene, workspace, topic, overrides }: ImageReviewInput): Promise<ImageReviewResult> {
  const preview = await sharp(bytes).rotate().resize({ width: REVIEW_SIDE, height: REVIEW_SIDE, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();

  const result = await runAITask<ImageReview>({
    task: "pipeline.image_review",
    tier: "fast",
    schema: imageReviewSchema,
    overrides,
    temperature: 0,
    maxTokens: 400,
    messages: [
      {
        role: "user",
        images: [{ mimeType: "image/jpeg", data: preview.toString("base64") }],
        content: [
          "You are checking an AI-generated photo before a designer adds the headline to it. All words are added later by the designer, so the photo itself must contain no text at all.",
          `PLANNED SCENE: ${scene.visual.description}`,
          `FOR: ${workspace.name}, a ${industryPhrase(workspace.industry)} business in ${cityOf(workspace.location)}; the post is about "${topic}".`,
          "",
          "Look at the whole image, including small and blurry background areas.",
          "- visibleText: true if you see ANY letters, words, numbers, logos, watermarks or garbled text-like marks anywhere (signs, screens, clothing, packaging, paper, walls), even small or blurry.",
          "- distortions: true if any person or object is visibly malformed: extra, missing or fused fingers, warped faces or teeth, duplicated limbs, melted or physically impossible objects.",
          "- fit 1-5: does it show the planned scene in a way that suits this business? 1 = wrong or unsuitable, 3 = acceptable, 5 = ideal.",
          '- problems: a short phrase for each problem, e.g. "garbled lettering on the wall poster".',
          "",
          'Return JSON only: {"visibleText":false,"distortions":false,"fit":4,"problems":[]}',
        ].join("\n"),
      },
    ],
    // No model looked at the image; the caller treats this as unreviewed.
    mock: () => ({ visibleText: false, distortions: false, fit: MIN_IMAGE_FIT, problems: [] }),
  });

  if (result.meta.mock) return { review: null, costUsd: 0 };
  return { review: { ...result.data, passed: imagePassed(result.data) }, costUsd: result.meta.costUsd ?? 0 };
}
