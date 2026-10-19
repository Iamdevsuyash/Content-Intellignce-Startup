/**
 * `script` stage — the words of the post: on-image headline, supporting line and CTA, plus the
 * caption, hashtags and alt text. Visual decisions belong to the storyboard stage.
 */
import { compliancePromptLines } from "@/lib/compliance";
import { languageInstruction } from "@/lib/workspace/language";
import { runAITask, type AITaskResult } from "@/lib/ai/client";
import { SYSTEM_PERSONA, summarizeContext, type WorkspaceContext } from "@/lib/ai/context";
import type { GenerationInput, Tone, Workspace } from "@/lib/types";
import { COPY_TARGETS, postScriptSchema, type PostScript } from "../schemas";
import { capitalize, cityOf, clampWords, industryPhrase, trendPromptLines } from "../text";
import type { StageOptions } from "./options";

export async function runScriptStage(
  ctx: WorkspaceContext,
  input: GenerationInput,
  opts: StageOptions = {},
): Promise<AITaskResult<PostScript>> {
  const { workspace } = ctx;
  const tone = input.tone ?? workspace.brand.tone;
  return runAITask<PostScript>({
    task: "pipeline.script",
    schema: postScriptSchema,
    overrides: opts.overrides,
    temperature: 0.8,
    maxTokens: 1200,
    messages: [
      { role: "system", content: SYSTEM_PERSONA },
      {
        role: "user",
        content: [
          `Write the copy for ONE branded single-image ${input.platform} post (1080×1350). The image model never renders text; your headline, supporting line and CTA are typeset on the image by a designer, so they must read well on their own.`,
          `TOPIC: ${input.topic}`,
          input.notes ? `EXTRA DIRECTION FROM THE BUSINESS: ${input.notes}` : "",
          ...trendPromptLines(input.trend),
          `TONE: ${tone}. ${languageInstruction(workspace.brand.language)}`,
          "",
          "Rules:",
          `- headline: at most ${COPY_TARGETS.headline} characters (about 3–7 words). Specific to the topic, a hook rather than a label. No hashtags, no emoji, no trailing full stop; a question keeps its question mark.`,
          `- supportingLine: at most ${COPY_TARGETS.supportingLine} characters. Adds the payoff or proof the headline promises. Use "" only if the headline fully stands alone.`,
          `- cta: at most ${COPY_TARGETS.cta} characters, an imperative that serves the business goals (e.g. "Book your visit"). No emoji.`,
          "- caption: 60–150 words. Opens with a hook line, gives real value about the topic, ends with the CTA. Emoji sparingly.",
          "- hashtags: 6–12, without #, mixing topic, industry and local tags. No spaces inside a tag.",
          "- altText: one sentence describing the finished post for screen readers.",
          "- Follow the brand guidelines. Never invent prices, offers, statistics or guarantees that are not in the context or direction.",
          ...compliancePromptLines(workspace.details.compliance.ruleset),
          opts.feedback ? `\nA previous version was rejected. Fix this: ${opts.feedback}` : "",
          "",
          'Return JSON only: {"headline":"","supportingLine":"","cta":"","caption":"","hashtags":[],"altText":""}',
          "",
          `ACCOUNT CONTEXT:\n${summarizeContext(ctx)}`,
        ]
          .filter((l) => l !== "")
          .join("\n"),
      },
    ],
    mock: () => mockScript(workspace, input, tone),
  });
}

/* ---------------------------------- deterministic mock ---------------------------------- */

const TONE_CTAS: Record<Tone, string> = {
  professional: "Book a consultation",
  friendly: "Say hi in our DMs",
  educational: "Save this for later",
  witty: "Tag a friend",
  inspiring: "Start today",
  urgent: "Book now",
};

function ctaFor(workspace: Workspace, tone: Tone) {
  const goals = workspace.brand.goals.join(" ").toLowerCase();
  if (/book|appointment|consult|visit/.test(goals)) return "Book your visit";
  if (/order|sale|buy|shop|purchase/.test(goals)) return "Order now";
  if (/lead|enquir|inquir|call/.test(goals)) return "Message us today";
  return TONE_CTAS[tone];
}

export function mockScript(workspace: Workspace, input: GenerationInput, tone: Tone): PostScript {
  const city = cityOf(workspace.location);
  const topic = input.topic.trim().replace(/[.!]+$/, "");
  const headline = clampWords(capitalize(topic), COPY_TARGETS.headline);
  const usp = workspace.brand.usp.trim().replace(/[.!]+$/, "");
  const supportingLine = clampWords(usp ? `${usp}.` : `Simple, honest advice from ${workspace.name}.`, COPY_TARGETS.supportingLine);
  const cta = ctaFor(workspace, tone);

  const caption = [
    `${headline} 👇`,
    `We hear this one again and again at ${workspace.name} in ${city}, so here is the short, honest version. ` +
      `The details depend on your situation, which is why we always start by listening.` +
      (input.notes ? ` ${input.notes.trim()}` : ""),
    usp ? `Why ${workspace.name}? ${usp}.` : "",
    workspace.handle ? `${cta} — ${workspace.handle}` : cta,
  ]
    .filter(Boolean)
    .join("\n\n");

  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const topicTags = topic
    .toLowerCase()
    .split(/\s+/)
    .map(slug)
    .filter((w) => w.length > 3 && !["your", "while", "with", "that", "this", "from", "about", "what", "when", "should"].includes(w))
    .slice(0, 3);
  const industryTags = workspace.industry.split("-").map(slug).filter((w) => w.length > 2);
  const cityTag = slug(city);
  const hashtags = [...new Set([...topicTags, ...industryTags, cityTag, `${cityTag}${industryTags.at(-1) ?? "business"}`, slug(workspace.name)])]
    .filter((t) => t.length >= 2 && t.length <= 40)
    .slice(0, 12);

  return postScriptSchema.parse({
    headline,
    supportingLine,
    cta,
    caption,
    hashtags,
    altText: `Branded ${input.platform} post from ${workspace.name}, a ${industryPhrase(workspace.industry)} business in ${city}, with the headline "${headline}".`,
  });
}
