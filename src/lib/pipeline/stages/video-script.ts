/**
 * `script` stage for a short video — the opening hook, one on-screen line per following scene
 * (`beats`), the closing card's line and CTA, plus caption, hashtags and alt text. Most people
 * watch without sound, so the on-screen lines carry the whole message.
 */
import { compliancePromptLines } from "@/lib/compliance";
import { languageInstruction } from "@/lib/workspace/language";
import { runAITask, type AITaskResult } from "@/lib/ai/client";
import { SYSTEM_PERSONA, summarizeContext, type WorkspaceContext } from "@/lib/ai/context";
import type { GenerationInput, Tone, Workspace } from "@/lib/types";
import { COPY_TARGETS, VIDEO_DURATION, VOICEOVER_TARGETS, videoScriptSchema, type VideoScript } from "../schemas";
import { capitalize, cityOf, clampWords, industryPhrase, trendPromptLines } from "../text";
import type { StageOptions } from "./options";
import { mockScript } from "./script";

export async function runVideoScriptStage(ctx: WorkspaceContext, input: GenerationInput, opts: StageOptions = {}): Promise<AITaskResult<VideoScript>> {
  const { workspace } = ctx;
  const tone = input.tone ?? workspace.brand.tone;
  return runAITask<VideoScript>({
    task: "pipeline.video_script",
    schema: videoScriptSchema,
    overrides: opts.overrides,
    temperature: 0.8,
    maxTokens: 1400,
    messages: [
      { role: "system", content: SYSTEM_PERSONA },
      {
        role: "user",
        content: [
          `Write the words for ONE short vertical ${input.platform} video (${VIDEO_DURATION.min}–${VIDEO_DURATION.max} seconds, 9:16) made of 3–5 scenes. Each scene shows one picture with slow camera motion and ONE line of big on-screen text, typeset by a designer; a closing card then shows the business name, a closing line and the call to action. Most people watch without sound, so the on-screen lines must tell the whole story on their own.`,
          `TOPIC: ${input.topic}`,
          input.notes ? `EXTRA DIRECTION FROM THE BUSINESS: ${input.notes}` : "",
          ...trendPromptLines(input.trend),
          `TONE: ${tone}. ${languageInstruction(workspace.brand.language)}`,
          "",
          "Rules:",
          `- headline: the hook on the first scene, at most ${COPY_TARGETS.headline} characters (about 3–7 words). It must stop the scroll: a question, a surprising point from the context, or a clear promise. No hashtags, no emoji, no trailing full stop; a question keeps its question mark.`,
          `- beats: 2–4 lines, one per following scene, each at most ${COPY_TARGETS.beat} characters. Together they deliver what the hook promises: one idea per line, in a logical order, without repeating the hook. No hashtags or emoji.`,
          `- supportingLine: at most ${COPY_TARGETS.supportingLine} characters, shown on the closing card directly under the business name, so never repeat the name: the proof, offer or where to find the business. Use "" if there is nothing specific to say.`,
          `- cta: at most ${COPY_TARGETS.cta} characters, an imperative that serves the business goals (e.g. "Book your visit"). No emoji.`,
          `- voiceover: what a narrator says, in order: one entry for the hook scene, one for each beat, and a last one for the closing card (so beats + 2 entries). Natural spoken sentences that say what the scene's line says, a little fuller; at most ${VOICEOVER_TARGETS.lineWords} words each and about ${VOICEOVER_TARGETS.totalWords} words in total, so it fits the video. The last entry invites the viewer to act. Only the words to be spoken: no stage directions, labels, hashtags or emoji.`,
          "- caption: 60–150 words. Opens with a hook line, gives real value about the topic, ends with the CTA. Emoji sparingly.",
          "- hashtags: 6–12, without #, mixing topic, industry and local tags. No spaces inside a tag.",
          "- altText: one sentence describing the finished video for screen readers.",
          "- Follow the brand guidelines. Never invent prices, offers, statistics or guarantees that are not in the context or direction.",
          ...compliancePromptLines(workspace.details.compliance.ruleset),
          opts.feedback ? `\nA previous version was rejected. Fix this: ${opts.feedback}` : "",
          "",
          'Return JSON only: {"headline":"","beats":["",""],"supportingLine":"","cta":"","voiceover":["","","",""],"caption":"","hashtags":[],"altText":""}',
          "",
          `ACCOUNT CONTEXT:\n${summarizeContext(ctx)}`,
        ]
          .filter((l) => l !== "")
          .join("\n"),
      },
    ],
    mock: () => mockVideoScript(workspace, input, tone),
  });
}

/* ---------------------------------- deterministic mock ---------------------------------- */

/** The image-post mock's words plus scene lines built from the business profile. */
export function mockVideoScript(workspace: Workspace, input: GenerationInput, tone: Tone): VideoScript {
  const post = mockScript(workspace, input, tone);
  const city = cityOf(workspace.location);
  const candidates = [
    input.notes?.trim() ?? "",
    ...workspace.brand.services.slice(0, 2).map((s) => `${capitalize(s.trim())} in ${city}`),
    `Ask the team at ${workspace.name}`,
    `Here for you in ${city}`,
  ];
  const beats: string[] = [];
  for (const c of candidates) {
    const line = clampWords(c.replace(/[.!]+$/, ""), COPY_TARGETS.beat);
    if (line.length >= 3 && !beats.some((b) => b.toLowerCase() === line.toLowerCase())) beats.push(line);
  }

  const chosen = beats.slice(0, 3);
  return videoScriptSchema.parse({
    ...post,
    beats: chosen,
    // The narrator says the on-screen lines, then the call to action.
    voiceover: [post.headline, ...chosen, `${post.cta}.`].map((l) => l.replace(/\.+$/, ".")),
    altText: `Short vertical ${input.platform} video from ${workspace.name}, a ${industryPhrase(workspace.industry)} business in ${city}, opening with "${post.headline}".`,
  });
}
