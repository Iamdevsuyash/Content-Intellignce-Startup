/**
 * Vision review of composed frames, run by the composition stage on what a viewer will see: the
 * picture with the typeset text on top. A vision model looks for text covering a face, a subject cut
 * off by the frame and text that is hard to read; none of that is visible to the rules or to the
 * text-only copy review.
 *
 * All frames go in one request (one call per post or video). Returns null when no model looked
 * (offline mock, a text-only model, an outage), so a missing review never blocks delivery. Findings
 * are shown as warnings by quality check: a wrong "problem" from a small model must not cost a
 * whole new render.
 */
import sharp from "sharp";
import { runAITask } from "@/lib/ai/client";
import type { AIRequestOverrides } from "@/lib/ai/config";
import { errorMessage } from "@/lib/errors";
import type { Workspace } from "@/lib/types";
import { frameReviewSchema, type FrameReview } from "../schemas";
import { cityOf, industryPhrase } from "../text";

/** Long side of each frame sent for review: enough to read the text, cheap on tokens. */
const REVIEW_SIDE = 1024;

export interface ReviewFrameInput {
  /** The finished frame: a JPEG or PNG. */
  bytes: Uint8Array;
  /** What the planned picture shows (from the storyboard). */
  picture: string;
  /** The typeset lines, as they appear. */
  text: string[];
}

export interface FrameReviewResult {
  review: FrameReview | null;
  costUsd: number;
}

/** A video scene as it appears on screen: the (moving) background at rest with its overlay on top. */
export async function stillOfScene(background: Uint8Array, overlay: Uint8Array, canvas: { width: number; height: number }): Promise<Uint8Array> {
  const base = await sharp(background).resize(canvas.width, canvas.height, { fit: "cover" }).toBuffer();
  return new Uint8Array(await sharp(base).composite([{ input: Buffer.from(overlay), top: 0, left: 0 }]).jpeg({ quality: 88 }).toBuffer());
}

export async function reviewComposedFrames({
  frames,
  workspace,
  topic,
  kind,
  overrides,
}: {
  frames: ReviewFrameInput[];
  workspace: Workspace;
  topic: string;
  kind: "post" | "video";
  overrides?: AIRequestOverrides;
}): Promise<FrameReviewResult> {
  if (!frames.length) return { review: null, costUsd: 0 };
  try {
    const images = await Promise.all(
      frames.map(async (f) => ({
        mimeType: "image/jpeg" as const,
        data: (await sharp(f.bytes).rotate().resize({ width: REVIEW_SIDE, height: REVIEW_SIDE, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()).toString("base64"),
      })),
    );
    const result = await runAITask<FrameReview>({
      task: "pipeline.frame_review",
      tier: "fast",
      schema: frameReviewSchema,
      overrides,
      temperature: 0,
      maxTokens: 150 + 130 * frames.length,
      messages: [
        {
          role: "user",
          images,
          content: [
            `You are checking the finished ${kind === "video" ? "scenes of a short vertical video" : "image post"} for ${workspace.name}, a ${industryPhrase(workspace.industry)} business in ${cityOf(workspace.location)}, about "${topic}".`,
            `Each image is the final design exactly as a viewer sees it: a picture with the typeset text on top. There ${frames.length === 1 ? "is 1 image" : `are ${frames.length} images`}, in this order:`,
            ...frames.map((f, i) => `${i + 1}. picture: ${f.picture} | text: ${f.text.map((t) => `"${t}"`).join(" / ") || "(none)"}`),
            "",
            "For each image answer:",
            "- textCoversSubject: true only if the text sits on top of a person's face or on the main subject of the picture. Text over plain or background areas is fine.",
            "- awkwardCrop: true only if a person or the main subject is cut off awkwardly by the edge of the frame (half a face, a cropped head, a chopped product).",
            "- textLegible: false if any of the text is hard to read against what is behind it (low contrast, busy or bright patches). Otherwise true.",
            '- problems: a short phrase for each real problem, e.g. "headline covers the dentist\'s face".',
            "Only report real, visible problems. Do not comment on style, colours or the wording.",
            "",
            `Return JSON only: {"frames":[{"frame":1,"textCoversSubject":false,"awkwardCrop":false,"textLegible":true,"problems":[]}]} with one entry per image.`,
          ].join("\n"),
        },
      ],
      // No model looked at the frames; the caller treats this as unreviewed.
      mock: () => ({ frames: [] }),
    });
    if (result.meta.mock) return { review: null, costUsd: 0 };
    // Ignore entries for images that were not sent.
    return { review: { frames: result.data.frames.filter((f: FrameReview["frames"][number]) => f.frame <= frames.length) }, costUsd: result.meta.costUsd ?? 0 };
  } catch (err) {
    console.warn(`[sitare/frame-review] skipped: ${errorMessage(err)}`);
    return { review: null, costUsd: 0 };
  }
}
