import type { AIRequestOverrides } from "../config";
import { runAITask } from "../client";
import { SYSTEM_PERSONA, summarizeContext, type WorkspaceContext } from "../context";
import { generatedContentSchema, type GenerateInput, type GeneratedContent } from "../schemas";
import { computePerformanceScore, inferCategory } from "@/lib/scoring/performance-score";
import { INDUSTRIES, type ContentFormat, type Industry, type Platform } from "@/lib/types";

export async function generateContentIdeas(ctx: WorkspaceContext, input: GenerateInput, overrides?: AIRequestOverrides) {
  const industryLabel = INDUSTRIES.find((i) => i.value === input.industry)?.label ?? input.industry;
  return runAITask<GeneratedContent>({
    task: "generateContentIdeas",
    schema: generatedContentSchema,
    overrides,
    temperature: 0.9,
    maxTokens: 2500,
    messages: [
      { role: "system", content: SYSTEM_PERSONA },
      {
        role: "user",
        content: `Create one ready-to-shoot piece of content. Return JSON {hook, idea, script, scenes:[{scene:number,duration:"0-3s",visual,audio}], caption, hashtags:[8-12 without #], cta, predictedScore:0-100, alternativeHooks:[3]}.\nINDUSTRY: ${industryLabel}\nPLATFORM: ${input.platform}\nCONTENT TYPE: ${input.contentType}\nAUDIENCE: ${input.audience}\nTONE: ${input.tone}\n${input.topic ? `TOPIC: ${input.topic}\n` : ""}BRAND: ${input.brandName ?? ctx.workspace.name}, ${input.location ?? ctx.workspace.location}\n\nScript should be 45–60 seconds for reels/videos, or slide-by-slide for carousels. Use Indian English and local references where natural.\n\nACCOUNT CONTEXT:\n${summarizeContext(ctx)}`,
      },
    ],
    mock: () => mockGenerate(ctx, input),
  });
}

function mockGenerate(ctx: WorkspaceContext, input: GenerateInput): GeneratedContent {
  const brand = input.brandName ?? ctx.workspace.name;
  const city = (input.location ?? ctx.workspace.location).split(",")[0];
  const topic = input.topic?.trim() || defaultTopic(input.industry as Industry);
  const tone = input.tone;
  const hook = pickHook(topic, tone, city);
  const scenes = buildScenes(topic, brand, input.contentType as ContentFormat);
  const hashtags = buildHashtags(topic, input.industry as Industry, city);
  const score = computePerformanceScore({
    idea: `${hook}. ${topic}`,
    hook,
    platform: input.platform as Platform,
    format: input.contentType as ContentFormat,
    category: inferCategory(topic),
    industry: (input.industry as Industry) ?? ctx.workspace.industry,
    postingHour: 19,
    trends: ctx.trends,
    accountSignals: ctx.signals,
    calibration: ctx.calibration,
  }).score;

  const ctas: Record<string, string> = {
    professional: `Book a consultation with ${brand} — link in bio.`,
    friendly: `Got questions? DM us 'HELLO' and we'll help you out 💬`,
    educational: `Save this post and share it with someone who needs it. 🔖`,
    witty: `Tag the friend who definitely needs to see this. 👀`,
    inspiring: `Your best smile starts with one small step. Book today. ✨`,
    urgent: `Slots are limited this week — book now before they fill up. ⏰`,
  };
  const cta = ctas[tone] ?? ctas.educational;

  return {
    hook,
    idea: `A ${input.contentType} for ${input.audience} that turns "${topic}" into a clear, ${tone} explanation — opening with a curiosity hook, showing a quick real-world demonstration, and closing with one memorable rule to follow.`,
    script: buildScript(hook, topic, brand, city, tone, input.contentType as ContentFormat),
    scenes,
    caption: `${hook}\n\n${topic.charAt(0).toUpperCase() + topic.slice(1)} — explained simply by the team at ${brand}, ${city}. Most people get this wrong, and it costs them later. Here's what actually matters (and what doesn't).\n\n${cta}`,
    hashtags,
    cta,
    predictedScore: score,
    alternativeHooks: [
      `${capitalize(topic)}: 3 things your ${industryNoun(input.industry as Industry)} wishes you knew`,
      `Stop doing this if you care about ${topicNoun(topic)}`,
      `I asked 100 patients about ${topicNoun(topic)}. 90 got it wrong.`,
    ],
  };
}

function defaultTopic(industry: Industry) {
  const map: Partial<Record<Industry, string>> = {
    "healthcare-dental": "why gums bleed while brushing",
    "healthcare-clinic": "signs you should not ignore before a check-up",
    "healthcare-skin": "why sunscreen matters even on cloudy days",
    "healthcare-physician": "when a fever needs a doctor's visit",
    "healthcare-physio": "why back pain keeps coming back",
    "healthcare-homeopathy": "what happens at a first homeopathy consultation",
    "healthcare-ayurveda": "a simple morning routine for better digestion",
    fitness: "the one warm-up mistake that stalls progress",
    beauty: "why your skincare routine stops working after 3 months",
    "real-estate": "hidden costs when buying your first flat",
    education: "how to study 2 hours and remember more than 6",
    restaurant: "what the chef eats after closing",
    "personal-brand": "the lesson that changed how I work",
    ecommerce: "what actually happens after you place an order",
    finance: "the SIP mistake that costs lakhs over 10 years",
  };
  return map[industry] ?? "the mistake most people make";
}
function industryNoun(industry: Industry) {
  const map: Partial<Record<Industry, string>> = { "healthcare-dental": "dentist", "healthcare-clinic": "doctor", "healthcare-skin": "dermatologist", "healthcare-physician": "physician", "healthcare-physio": "physiotherapist", "healthcare-homeopathy": "homeopath", "healthcare-ayurveda": "vaidya", fitness: "trainer", beauty: "dermatologist", "real-estate": "agent", education: "teacher", restaurant: "chef", finance: "advisor" };
  return map[industry] ?? "expert";
}
function topicNoun(topic: string) {
  return topic.replace(/^(why|how|what|the|is|are)\s+/i, "").replace(/\?$/, "");
}
function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function pickHook(topic: string, tone: string, city: string) {
  const t = topicNoun(topic);
  const options: Record<string, string> = {
    professional: `Here's what most people in ${city} get wrong about ${t}.`,
    friendly: `Okay, real talk — ${t}. Let's fix this in 60 seconds. 😊`,
    educational: `3 things you need to know about ${t}.`,
    witty: `${capitalize(t)}? Yeah… we need to talk. 😬`,
    inspiring: `Small habit, big change: ${t}.`,
    urgent: `Don't ignore this sign — ${t}.`,
  };
  return options[tone] ?? options.educational;
}
function buildScenes(topic: string, brand: string, format: ContentFormat) {
  if (format === "carousel") {
    return [
      { scene: 1, duration: "Slide 1", visual: `Bold title card: "${capitalize(topicNoun(topic))}"`, audio: "Hook text overlay, brand colour background" },
      { scene: 2, duration: "Slide 2", visual: "The common mistake, illustrated", audio: "One sentence: what people get wrong" },
      { scene: 3, duration: "Slide 3", visual: "Why it happens (simple diagram)", audio: "Explain the cause in plain language" },
      { scene: 4, duration: "Slide 4", visual: "The fix — 3 bullet points", audio: "Actionable, numbered steps" },
      { scene: 5, duration: "Slide 5", visual: `${brand} logo + CTA`, audio: "Save & share prompt" },
    ];
  }
  return [
    { scene: 1, duration: "0–3s", visual: "Tight close-up, direct to camera, on-screen hook text", audio: "Spoken hook, trending low-key audio underneath" },
    { scene: 2, duration: "3–15s", visual: "Cut to the problem: quick demo or before shot", audio: "Explain the mistake — 2 sentences max" },
    { scene: 3, duration: "15–35s", visual: "The fix, shown step by step with captions", audio: "Numbered steps, one per cut" },
    { scene: 4, duration: "35–50s", visual: "Result / after shot, patient or product in frame", audio: "One memorable rule to remember" },
    { scene: 5, duration: "50–60s", visual: `${brand} end card with CTA and handle`, audio: "CTA spoken + text overlay" },
  ];
}
function buildScript(hook: string, topic: string, brand: string, city: string, tone: string, format: ContentFormat) {
  if (format === "carousel") {
    return `SLIDE 1 — ${hook}\nSLIDE 2 — The mistake: most people think ${topicNoun(topic)} is normal. It isn't.\nSLIDE 3 — Why it happens: usually a small daily habit, not a big problem — yet.\nSLIDE 4 — The fix: 1) Switch to a soft brush 2) Two minutes, twice a day 3) Don't skip the gum line.\nSLIDE 5 — Still happening after 2 weeks? That's when to see us at ${brand}, ${city}.`;
  }
  return `[0–3s] ${hook}\n\n[3–15s] Every week at ${brand} in ${city}, we meet people who thought ${topicNoun(topic)} was "normal". It's not — it's an early warning sign, and the good news is it's usually easy to fix.\n\n[15–35s] Here's what to do. One: switch to a soft-bristle brush and go gentle at the gum line. Two: brush for two full minutes — set a timer, most people stop at 45 seconds. Three: floss once a day; if it bleeds at first, that's normal and it improves within a week.\n\n[35–50s] Give it two weeks. If it's still happening, that's your cue to get it checked — early treatment is quick and painless.\n\n[50–60s] ${tone === "urgent" ? "Don't wait on this." : "Save this for later."} Follow ${brand} for more honest, simple advice.`;
}
function buildHashtags(topic: string, industry: Industry, city: string) {
  const base = topicNoun(topic)
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3 && !["your", "while", "with", "that", "this", "from", "about"].includes(w))
    .slice(0, 3)
    .map((w) => w.replace(/[^a-z]/g, ""));
  const industryTags: Partial<Record<Industry, string[]>> = {
    "healthcare-dental": ["dentist", "dentaltips", "oralhealth", "smile", "dentalcare"],
    "healthcare-clinic": ["doctor", "healthtips", "clinic", "wellness"],
    "healthcare-skin": ["skincare", "dermatologist", "haircare", "skinhealth"],
    "healthcare-physician": ["healthtips", "generalphysician", "wellness", "preventivecare"],
    "healthcare-physio": ["physiotherapy", "backpain", "posture", "rehab"],
    "healthcare-homeopathy": ["homeopathy", "healthtips", "wellness", "familyhealth"],
    "healthcare-ayurveda": ["ayurveda", "dinacharya", "healthyhabits", "wellness"],
    fitness: ["fitness", "workout", "gym", "fitindia"],
    beauty: ["skincare", "beauty", "glowingskin"],
    "real-estate": ["realestate", "homebuying", "property"],
    education: ["studytips", "learning", "education"],
    restaurant: ["foodie", "chef", "recipe"],
    "personal-brand": ["founder", "mindset", "growth"],
    ecommerce: ["d2c", "shopping", "newlaunch"],
    finance: ["personalfinance", "investing", "moneytips"],
  };
  const cityTag = city.toLowerCase().replace(/[^a-z]/g, "");
  return [...new Set([...base, ...(industryTags[industry] ?? ["tips"]), cityTag, `${cityTag}${industryTags[industry]?.[0] ?? "business"}`, "explained", "reels"])].slice(0, 12);
}
