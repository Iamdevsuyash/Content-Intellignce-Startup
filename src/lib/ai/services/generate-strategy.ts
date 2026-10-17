import type { AIRequestOverrides } from "../config";
import { runAITask } from "../client";
import { systemPersona, summarizeContext, type WorkspaceContext } from "../context";
import { strategyPlanSchema, type StrategyInput, type StrategyPlan } from "../schemas";
import { createRng } from "@/lib/demo/rng";
import { computePerformanceScore } from "@/lib/scoring/performance-score";
import type { ContentCategory, ContentFormat, Platform } from "@/lib/types";

export async function generateContentStrategy(ctx: WorkspaceContext, input: StrategyInput, overrides?: AIRequestOverrides) {
  return runAITask<StrategyPlan>({
    task: "generateContentStrategy",
    schema: strategyPlanSchema,
    overrides,
    temperature: 0.8,
    maxTokens: 6000,
    messages: [
      { role: "system", content: systemPersona(ctx.workspace) },
      {
        role: "user",
        content: `Create a ${input.days}-day content plan starting ${input.startDate} with about ${input.postsPerWeek} posts per week${input.goals?.length ? ` focused on: ${input.goals.join(", ")}` : ""}${input.platforms?.length ? ` on ${input.platforms.join(", ")}` : ""}. Return JSON {theme, pillars:[{name, share:percent, why}], weeklyCadence, items:[{date:"YYYY-MM-DD", time:"HH:mm", title, platform, format, category, hook, notes, predictedScore:0-100, source:"ai"|"trend"}]}. Use the best posting hours, weight toward the top-performing categories/formats and include 4–6 trend-aligned posts. Every date must be within the range.\n\nACCOUNT CONTEXT:\n${summarizeContext(ctx)}`,
      },
    ],
    mock: () => mockStrategy(ctx, input),
  });
}

function addDays(dateStr: string, days: number) {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const IDEA_BANK: { title: string; hook: string; category: ContentCategory; format: ContentFormat; platform: Platform }[] = [
  { title: "3 signs your gums need attention", hook: "If your gums bleed when you brush, watch this.", category: "educational", format: "reel", platform: "instagram" },
  { title: "Smile of the Week: aligner reveal", hook: "8 months. Zero metal. Watch the reveal.", category: "before-after", format: "reel", platform: "instagram" },
  { title: "Dentist reacts: viral whitening hack", hook: "Please don't put this on your teeth.", category: "trend", format: "reel", platform: "instagram" },
  { title: "Honest cost guide: dental implants", hook: "What an implant actually costs in Varanasi (no hidden fees).", category: "faq", format: "video", platform: "youtube" },
  { title: "Kids' first visit walkthrough", hook: "Here's exactly what happens on your child's first visit.", category: "behind-the-scenes", format: "reel", platform: "instagram" },
  { title: "Myth: sugar-free means cavity-free", hook: "Sugar-free doesn't mean safe. Here's why.", category: "myth-busting", format: "reel", platform: "instagram" },
  { title: "Patient story: overcoming dental fear", hook: "She hadn't seen a dentist in 12 years. Then this happened.", category: "testimonial", format: "reel", platform: "instagram" },
  { title: "Braces vs aligners: total cost over 18 months", hook: "Which is actually cheaper? The numbers surprised us.", category: "educational", format: "carousel", platform: "instagram" },
  { title: "Satisfying scaling — 30 seconds", hook: "10 years of tartar, gone in 30 seconds.", category: "trend", format: "reel", platform: "instagram" },
  { title: "Wedding season smile plan (60 days)", hook: "Getting married in 60 days? Start this now.", category: "promotional", format: "carousel", platform: "instagram" },
  { title: "5 brushing mistakes you make at night", hook: "You're brushing wrong at night. Here's the fix.", category: "educational", format: "reel", platform: "instagram" },
  { title: "Meet the team: our sterilisation process", hook: "What happens to every instrument before it touches you.", category: "behind-the-scenes", format: "video", platform: "youtube" },
  { title: "Mouth taping: dentist's honest take", hook: "Everyone's taping their mouth at night. Should you?", category: "trend", format: "reel", platform: "instagram" },
  { title: "Sensitive teeth after coffee? Try this", hook: "Coffee hurts your teeth? Do this tonight.", category: "educational", format: "reel", platform: "instagram" },
  { title: "Diwali sweets without the cavities", hook: "Eat all the mithai. Just follow these 3 rules.", category: "educational", format: "carousel", platform: "facebook" },
  { title: "Root canal: what it actually feels like", hook: "It's not what you think. Watch a real one.", category: "faq", format: "reel", platform: "instagram" },
  { title: "Community: free checkup camp recap", hook: "We checked 140 smiles this Sunday. Here's what we found.", category: "community", format: "image", platform: "facebook" },
  { title: "Veneers: 2 visits, new smile", hook: "Two appointments. One completely new smile.", category: "before-after", format: "carousel", platform: "instagram" },
  { title: "Oil pulling: we tested it for 7 days", hook: "Dentist tries oil pulling for a week. Verdict inside.", category: "trend", format: "reel", platform: "instagram" },
  { title: "Bad breath: 4 causes nobody talks about", hook: "It's probably not your toothpaste.", category: "educational", format: "reel", platform: "instagram" },
];

function mockStrategy(ctx: WorkspaceContext, input: StrategyInput): StrategyPlan {
  const rng = createRng(input.startDate.split("-").reduce((s, x) => s + Number(x), 0) + input.days);
  const totalPosts = Math.round((input.days / 7) * input.postsPerWeek);
  const bestHours = ctx.signals.bestHours.length ? ctx.signals.bestHours : [18, 19, 20];
  const platforms = (input.platforms as Platform[] | undefined)?.length ? (input.platforms as Platform[]) : ctx.workspace.platforms;
  const bank = rng.shuffle(IDEA_BANK.filter((i) => platforms.includes(i.platform)));
  const items: StrategyPlan["items"] = [];
  const step = input.days / totalPosts;

  for (let i = 0; i < totalPosts; i++) {
    const idea = bank[i % bank.length];
    const date = addDays(input.startDate, Math.min(input.days - 1, Math.round(i * step + rng.float(0, step * 0.6))));
    const hour = rng.pick(bestHours);
    const score = computePerformanceScore({
      idea: idea.title,
      hook: idea.hook,
      platform: idea.platform,
      format: idea.format,
      category: idea.category,
      industry: ctx.workspace.industry,
      postingHour: hour,
      trends: ctx.trends,
      accountSignals: ctx.signals,
      calibration: ctx.calibration,
    }).score;
    items.push({
      date,
      time: `${String(hour).padStart(2, "0")}:${rng.pick(["00", "30"])}`,
      title: idea.title,
      platform: idea.platform,
      format: idea.format,
      category: idea.category,
      hook: idea.hook,
      notes: idea.category === "trend" ? "Trend-aligned: shoot within 72h of scheduling to stay early." : undefined,
      predictedScore: score,
      source: idea.category === "trend" ? "trend" : "ai",
    });
  }
  items.sort((a, b) => (a.date < b.date ? -1 : 1));

  return {
    theme: "Educate first, transform second, promote last",
    pillars: [
      { name: "Educational reels", share: 40, why: "Your highest-reach and highest-save category; compounds discovery" },
      { name: "Transformations & stories", share: 25, why: "Closes the before/after gap versus competitors and drives enquiries" },
      { name: "Trend & myth-busting", share: 20, why: "Fast reach lift; positions the clinic as the local authority" },
      { name: "Behind the scenes & community", share: 10, why: "Trust and recruitment; humanises the brand" },
      { name: "Promotional", share: 5, why: "Kept minimal — offers live in CTAs of value posts" },
    ],
    weeklyCadence: `${input.postsPerWeek} posts/week: ${Math.max(2, Math.round(input.postsPerWeek * 0.6))} reels, 1 carousel, 1 story-led post; publish at ${bestHours.map((h) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "am" : "pm"}`).join(" / ")}.`,
    items,
  };
}
