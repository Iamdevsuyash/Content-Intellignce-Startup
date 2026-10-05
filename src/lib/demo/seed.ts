import { createRng } from "./rng";
import type {
  CalendarItem,
  Competitor,
  CompetitorPost,
  ContentCategory,
  ContentFormat,
  DailyMetric,
  Platform,
  Post,
  Trend,
  TrendLabel,
  Workspace,
} from "@/lib/types";

/** The demo "today" — anchors all relative dates so the demo is stable. */
export const DEMO_TODAY = "2026-09-03";
export const DEMO_WORKSPACE_ID = "ws_smilecare";

export const demoWorkspace: Workspace = {
  id: DEMO_WORKSPACE_ID,
  name: "SmileCare Dental Clinic",
  industry: "healthcare-dental",
  location: "Varanasi, Uttar Pradesh",
  description:
    "Family dental clinic in Lanka, Varanasi offering implants, braces, aligners, whitening and paediatric dentistry.",
  handle: "@smilecare.varanasi",
  followers: 18420,
  platforms: ["instagram", "facebook", "youtube"],
  timezone: "Asia/Kolkata",
  plan: "pro",
  brand: {
    services: ["Dental implants", "Braces & clear aligners", "Teeth whitening", "Root canal treatment", "Paediatric dentistry"],
    targetAudience: "Families and young professionals in Varanasi who want gentle, trustworthy dental care",
    usp: "Painless, transparent-priced dentistry with same-day appointments",
    goals: ["More appointment bookings", "Build trust through education"],
    tone: "friendly",
    language: "English",
    colors: ["#0f766e", "#f0fdfa", "#f59e0b"],
    headingFont: "Poppins",
    bodyFont: "Inter",
    guidelines: "Never promise guaranteed results or show graphic procedures. Prefer real clinic and team photos.",
    logoAssetId: null,
  },
};

/* ---------------------------------------------------------------------------------------------- */
/* Helpers                                                                                          */
/* ---------------------------------------------------------------------------------------------- */

function iso(date: Date) {
  return date.toISOString().slice(0, 10);
}
function addDays(dateStr: string, days: number) {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}
export function daysBetween(a: string, b: string) {
  return Math.round((new Date(b + "T00:00:00Z").getTime() - new Date(a + "T00:00:00Z").getTime()) / 86400000);
}
function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}
function round(n: number, d = 1) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

/* ---------------------------------------------------------------------------------------------- */
/* Posts                                                                                            */
/* ---------------------------------------------------------------------------------------------- */

interface PostTemplate {
  title: string;
  category: ContentCategory;
  format: ContentFormat;
  platform: Platform;
  emoji: string;
  hook: number; // hook strength 0-100
  tags: string[];
}

const POST_TEMPLATES: PostTemplate[] = [
  { title: "5 signs you need a root canal (and 2 you don't)", category: "educational", format: "reel", platform: "instagram", emoji: "🦷", hook: 86, tags: ["rootcanal", "dentaltips", "varanasi"] },
  { title: "Is teeth whitening safe? Dentist answers honestly", category: "myth-busting", format: "reel", platform: "instagram", emoji: "✨", hook: 82, tags: ["teethwhitening", "mythbusting", "dentist"] },
  { title: "Before & After: Invisible aligners in 8 months", category: "before-after", format: "carousel", platform: "instagram", emoji: "😁", hook: 90, tags: ["aligners", "smilemakeover", "beforeafter"] },
  { title: "Diwali offer: 20% off dental cleaning", category: "promotional", format: "image", platform: "instagram", emoji: "🪔", hook: 40, tags: ["diwalioffer", "dentalcleaning", "varanasi"] },
  { title: "A day in the life at SmileCare", category: "behind-the-scenes", format: "reel", platform: "instagram", emoji: "🎥", hook: 68, tags: ["bts", "dentalclinic", "team"] },
  { title: "Patient story: Riya's smile makeover journey", category: "testimonial", format: "video", platform: "youtube", emoji: "💬", hook: 74, tags: ["patientstory", "smilemakeover"] },
  { title: "Does sugar really cause cavities?", category: "myth-busting", format: "reel", platform: "instagram", emoji: "🍬", hook: 80, tags: ["cavities", "dentalfacts", "kids"] },
  { title: "How to brush properly — 2 minute guide", category: "educational", format: "reel", platform: "instagram", emoji: "🪥", hook: 72, tags: ["brushing", "oralhygiene", "dentaltips"] },
  { title: "Braces vs Aligners: which is right for you?", category: "educational", format: "carousel", platform: "instagram", emoji: "🔍", hook: 84, tags: ["braces", "aligners", "orthodontics"] },
  { title: "Dental implants: the complete cost breakdown in Varanasi", category: "faq", format: "video", platform: "youtube", emoji: "💰", hook: 88, tags: ["implants", "dentalcost", "varanasi"] },
  { title: "Meet Dr. Ananya — our paediatric specialist", category: "behind-the-scenes", format: "image", platform: "facebook", emoji: "👩‍⚕️", hook: 55, tags: ["team", "kidsdentist"] },
  { title: "Why do gums bleed while brushing?", category: "educational", format: "reel", platform: "instagram", emoji: "🩸", hook: 87, tags: ["gumhealth", "bleedinggums", "dentaltips"] },
  { title: "Free dental check-up camp this Sunday", category: "promotional", format: "image", platform: "facebook", emoji: "📢", hook: 48, tags: ["dentalcamp", "varanasi", "freecheckup"] },
  { title: "3 foods that stain your teeth (and one that cleans)", category: "educational", format: "carousel", platform: "instagram", emoji: "☕", hook: 78, tags: ["teethstains", "dentaltips"] },
  { title: "Wisdom tooth removal: what to expect", category: "faq", format: "reel", platform: "instagram", emoji: "😬", hook: 83, tags: ["wisdomtooth", "oralsurgery"] },
  { title: "Kids' first dental visit — how we make it fun", category: "behind-the-scenes", format: "reel", platform: "instagram", emoji: "🧒", hook: 70, tags: ["kidsdentist", "pediatricdentistry"] },
  { title: "Dentist reacts to viral 'DIY whitening' hacks", category: "trend", format: "reel", platform: "instagram", emoji: "🚫", hook: 92, tags: ["dentistreacts", "diywhitening", "viral"] },
  { title: "Smile confidently this wedding season", category: "promotional", format: "carousel", platform: "instagram", emoji: "💍", hook: 58, tags: ["weddingseason", "smilemakeover"] },
  { title: "What is a dental crown? Explained in 60 seconds", category: "educational", format: "reel", platform: "instagram", emoji: "👑", hook: 76, tags: ["dentalcrown", "explained"] },
  { title: "Mouth ulcers: causes and quick relief", category: "educational", format: "carousel", platform: "instagram", emoji: "🔥", hook: 79, tags: ["mouthulcer", "oralhealth"] },
  { title: "Patient review: pain-free root canal experience", category: "testimonial", format: "image", platform: "facebook", emoji: "⭐", hook: 60, tags: ["review", "rootcanal"] },
  { title: "Sensitive teeth? Try this tonight", category: "educational", format: "reel", platform: "instagram", emoji: "🧊", hook: 85, tags: ["sensitiveteeth", "dentaltips"] },
  { title: "The truth about charcoal toothpaste", category: "myth-busting", format: "reel", platform: "instagram", emoji: "⚫", hook: 81, tags: ["charcoaltoothpaste", "mythbusting"] },
  { title: "New: Same-day digital dental crowns at SmileCare", category: "promotional", format: "video", platform: "youtube", emoji: "🖨️", hook: 52, tags: ["digitaldentistry", "cerec"] },
  { title: "Ask the dentist: Your top 10 questions answered", category: "faq", format: "video", platform: "youtube", emoji: "❓", hook: 71, tags: ["askthedentist", "faq"] },
  { title: "Braces journey: month 1 vs month 12", category: "before-after", format: "reel", platform: "instagram", emoji: "📅", hook: 89, tags: ["braces", "transformation"] },
  { title: "Bad breath: 4 hidden causes", category: "educational", format: "reel", platform: "instagram", emoji: "😷", hook: 84, tags: ["badbreath", "halitosis", "dentaltips"] },
  { title: "Our clinic got a new smile wall!", category: "community", format: "image", platform: "instagram", emoji: "🖼️", hook: 45, tags: ["smilewall", "clinic"] },
  { title: "Dental care during pregnancy — what's safe", category: "educational", format: "carousel", platform: "instagram", emoji: "🤰", hook: 77, tags: ["pregnancy", "dentalcare"] },
  { title: "Monsoon dental tips for Varanasi families", category: "educational", format: "image", platform: "facebook", emoji: "🌧️", hook: 58, tags: ["monsoon", "varanasi", "dentaltips"] },
  { title: "Are dental X-rays dangerous?", category: "myth-busting", format: "reel", platform: "instagram", emoji: "☢️", hook: 80, tags: ["dentalxray", "mythbusting"] },
  { title: "Teeth cleaning in 30 seconds (satisfying)", category: "trend", format: "reel", platform: "instagram", emoji: "🫧", hook: 91, tags: ["satisfying", "teethcleaning", "scaling"] },
  { title: "What happens if you skip flossing for a year", category: "educational", format: "reel", platform: "instagram", emoji: "🧵", hook: 86, tags: ["flossing", "dentaltips"] },
  { title: "Independence Day: free consults for senior citizens", category: "promotional", format: "image", platform: "facebook", emoji: "🇮🇳", hook: 50, tags: ["independenceday", "seniorcitizens"] },
  { title: "Dentist explains: why your filling fell out", category: "faq", format: "reel", platform: "instagram", emoji: "🔧", hook: 82, tags: ["dentalfilling", "explained"] },
  { title: "Team SmileCare at the Varanasi Dental Conference", category: "community", format: "carousel", platform: "linkedin", emoji: "🎓", hook: 42, tags: ["conference", "dentistry"] },
  { title: "Kid-friendly tooth brushing song 🎵", category: "trend", format: "reel", platform: "instagram", emoji: "🎵", hook: 74, tags: ["kids", "brushingsong", "trend"] },
  { title: "Smile makeover: 4 veneers, 2 visits", category: "before-after", format: "carousel", platform: "instagram", emoji: "😍", hook: 88, tags: ["veneers", "smilemakeover"] },
  { title: "How much does a root canal cost in Varanasi?", category: "faq", format: "video", platform: "youtube", emoji: "🧾", hook: 85, tags: ["rootcanalcost", "varanasi"] },
  { title: "5 mistakes you make while brushing at night", category: "educational", format: "reel", platform: "instagram", emoji: "🌙", hook: 83, tags: ["brushing", "nightroutine"] },
  { title: "Thank you 18K followers! 🎉", category: "community", format: "image", platform: "instagram", emoji: "🎉", hook: 47, tags: ["thankyou", "milestone"] },
  { title: "Tooth decay in toddlers: early warning signs", category: "educational", format: "carousel", platform: "facebook", emoji: "🍼", hook: 75, tags: ["toddlers", "toothdecay"] },
  { title: "Why dentists don't recommend mouthwash daily", category: "myth-busting", format: "reel", platform: "instagram", emoji: "🧴", hook: 87, tags: ["mouthwash", "mythbusting"] },
  { title: "Behind the mask: sterilisation at SmileCare", category: "behind-the-scenes", format: "video", platform: "youtube", emoji: "🧼", hook: 62, tags: ["sterilisation", "safety"] },
  { title: "Teeth grinding at night? Here's the fix", category: "educational", format: "reel", platform: "instagram", emoji: "😤", hook: 84, tags: ["bruxism", "nightguard"] },
  { title: "Gum disease stages explained", category: "educational", format: "carousel", platform: "instagram", emoji: "📊", hook: 73, tags: ["gumdisease", "periodontitis"] },
  { title: "Book online in 30 seconds — new website live", category: "promotional", format: "image", platform: "instagram", emoji: "📲", hook: 44, tags: ["bookonline", "smilecare"] },
  { title: "Dentist tries the 'oil pulling' trend for 7 days", category: "trend", format: "reel", platform: "instagram", emoji: "🥥", hook: 90, tags: ["oilpulling", "dentisttries", "trend"] },
  { title: "Patient story: overcoming dental anxiety", category: "testimonial", format: "reel", platform: "instagram", emoji: "🫶", hook: 78, tags: ["dentalanxiety", "patientstory"] },
  { title: "Teacher's Day: caring for the people who care", category: "community", format: "image", platform: "facebook", emoji: "🍎", hook: 46, tags: ["teachersday", "community"] },
];

const THUMB_COLORS = ["#6d5dfc", "#4f8cff", "#2dd4bf", "#f472b6", "#fb923c", "#a78bfa", "#38bdf8", "#34d399", "#facc15", "#f87171"];

const CATEGORY_MULTIPLIER: Record<ContentCategory, number> = {
  educational: 1.35,
  "myth-busting": 1.3,
  "before-after": 1.4,
  trend: 1.45,
  faq: 1.1,
  testimonial: 0.95,
  "behind-the-scenes": 0.9,
  community: 0.7,
  promotional: 0.6,
};

const FORMAT_MULTIPLIER: Record<ContentFormat, number> = {
  reel: 1.5,
  carousel: 1.15,
  video: 1.05,
  image: 0.75,
  story: 0.6,
  text: 0.5,
};

const PLATFORM_BASE_REACH: Record<Platform, number> = {
  instagram: 9000,
  facebook: 4200,
  youtube: 6500,
  linkedin: 1500,
};

const HOURS = [8, 9, 11, 12, 13, 17, 18, 19, 20, 21];

function hourMultiplier(h: number) {
  if (h >= 18 && h <= 21) return 1.25;
  if (h >= 11 && h <= 13) return 1.1;
  if (h >= 8 && h <= 10) return 1.0;
  return 0.8;
}

function buildCaption(t: PostTemplate) {
  const cta: Record<ContentCategory, string> = {
    educational: "Save this for later and share with someone who needs it. 🦷",
    promotional: "Book your slot — link in bio or call the clinic. 📞",
    "behind-the-scenes": "Come say hi at our Lanka clinic! 👋",
    testimonial: "Want a story like this? DM us 'SMILE'. 💬",
    "myth-busting": "Follow @smilecare.varanasi for weekly dental myth-busting.",
    "before-after": "Book a free smile consultation — link in bio. ✨",
    faq: "Drop your questions below and we'll answer them next week. 👇",
    trend: "Tag a friend who needs to see this. 😄",
    community: "Thank you for being part of the SmileCare family. 💜",
  };
  return `${t.title}. ${cta[t.category]}\n\n${t.tags.map((x) => `#${x}`).join(" ")} #smilecarevaranasi #dentistvaranasi`;
}

export function generatePosts(): Post[] {
  const rng = createRng(20260903);
  const totalDays = 182; // ~6 months
  const start = addDays(DEMO_TODAY, -totalDays);
  const posts: Post[] = [];

  // Spread 50 posts across 6 months with slightly more recent density
  const dayOffsets = Array.from({ length: POST_TEMPLATES.length }, (_, i) => {
    const t = i / (POST_TEMPLATES.length - 1);
    return Math.round(Math.pow(t, 0.9) * (totalDays - 2)) + rng.int(0, 2);
  }).sort((a, b) => a - b);

  POST_TEMPLATES.forEach((t, i) => {
    const day = clamp(dayOffsets[i], 0, totalDays - 1);
    const date = addDays(start, day);
    const hour = rng.pick(HOURS);
    const recencyGrowth = 0.8 + (day / totalDays) * 0.45; // account grew over time
    const base = PLATFORM_BASE_REACH[t.platform] * CATEGORY_MULTIPLIER[t.category] * FORMAT_MULTIPLIER[t.format];
    const hookFactor = 0.55 + (t.hook / 100) * 0.9;
    const noise = clamp(rng.gauss(1, 0.28), 0.45, 2.4);
    const viral = t.hook >= 88 && rng.chance(0.35) ? rng.float(1.8, 3.6) : 1;
    const reach = Math.round(base * hookFactor * hourMultiplier(hour) * recencyGrowth * noise * viral);
    const impressions = Math.round(reach * rng.float(1.25, 1.7));

    const engBase = t.format === "reel" ? 0.062 : t.format === "carousel" ? 0.071 : 0.041;
    const engRate = clamp(engBase * (0.7 + t.hook / 150) * CATEGORY_MULTIPLIER[t.category] * rng.float(0.8, 1.25), 0.012, 0.16);
    const engagements = Math.round(reach * engRate);
    const saveShare = t.category === "educational" || t.category === "faq" ? 0.32 : t.category === "before-after" || t.category === "trend" ? 0.26 : 0.14;
    const saves = Math.round(engagements * saveShare * rng.float(0.8, 1.2));
    const shares = Math.round(engagements * (t.category === "trend" || t.category === "myth-busting" ? 0.16 : 0.08) * rng.float(0.8, 1.3));
    const comments = Math.round(engagements * (t.category === "faq" || t.category === "community" ? 0.11 : 0.05) * rng.float(0.7, 1.3));
    const likes = Math.max(0, engagements - saves - shares - comments);
    const views = t.format === "reel" || t.format === "video" ? Math.round(impressions * rng.float(0.9, 1.6)) : undefined;
    const engagementRate = round((engagements / Math.max(reach, 1)) * 100, 2);

    // Performance score: blend of relative reach/engagement/saves (explainable 0-100)
    const reachScore = clamp(Math.log10(reach + 1) / Math.log10(60000) * 100, 0, 100);
    const engScore = clamp((engagementRate / 9) * 100, 0, 100);
    const saveScore = clamp((saves / Math.max(reach, 1)) * 100 * 45, 0, 100);
    const performanceScore = Math.round(clamp(reachScore * 0.4 + engScore * 0.4 + saveScore * 0.2, 5, 99));

    posts.push({
      id: `post_${String(i + 1).padStart(3, "0")}`,
      workspaceId: DEMO_WORKSPACE_ID,
      title: t.title,
      caption: buildCaption(t),
      platform: t.platform,
      format: t.format,
      category: t.category,
      thumbnailColor: THUMB_COLORS[i % THUMB_COLORS.length],
      thumbnailEmoji: t.emoji,
      hashtags: [...t.tags, "smilecarevaranasi", "dentistvaranasi"],
      publishedAt: `${date}T${String(hour).padStart(2, "0")}:${rng.pick(["00", "15", "30", "45"])}:00+05:30`,
      hour,
      reach,
      impressions,
      likes,
      comments,
      shares,
      saves,
      views,
      engagementRate,
      performanceScore,
      hookStrength: t.hook,
    });
  });

  return posts.sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1));
}

/* ---------------------------------------------------------------------------------------------- */
/* Daily metrics — 6 months                                                                         */
/* ---------------------------------------------------------------------------------------------- */

export function generateDailyMetrics(posts: Post[]): DailyMetric[] {
  const rng = createRng(777);
  const totalDays = 182;
  const start = addDays(DEMO_TODAY, -totalDays);
  const postsByDay = new Map<string, Post[]>();
  posts.forEach((p) => {
    const d = p.publishedAt.slice(0, 10);
    postsByDay.set(d, [...(postsByDay.get(d) ?? []), p]);
  });

  let followers = 12960;
  const metrics: DailyMetric[] = [];
  for (let i = 0; i <= totalDays; i++) {
    const date = addDays(start, i);
    const dow = new Date(date + "T00:00:00Z").getUTCDay();
    const weekend = dow === 0 || dow === 6 ? 1.08 : 1;
    const trend = 1 + (i / totalDays) * 0.55; // organic growth
    const dayPosts = postsByDay.get(date) ?? [];
    const postBoost = dayPosts.reduce((s, p) => s + p.reach * 0.55, 0);
    // Spillover from posts within the last 3 days
    let spill = 0;
    for (let k = 1; k <= 3; k++) {
      const prev = postsByDay.get(addDays(date, -k)) ?? [];
      spill += prev.reduce((s, p) => s + p.reach * (0.25 / k), 0);
    }
    const baseline = 1450 * trend * weekend * clamp(rng.gauss(1, 0.12), 0.7, 1.35);
    const reach = Math.round(baseline + postBoost + spill);
    const impressions = Math.round(reach * rng.float(1.3, 1.6));
    const engagement = Math.round(reach * clamp(rng.gauss(0.052, 0.008), 0.03, 0.09) + dayPosts.length * 40);
    const followerDelta = Math.round(reach * rng.float(0.0032, 0.0055) - rng.int(0, 6) + (dayPosts.some((p) => p.performanceScore > 85) ? rng.int(40, 120) : 0));
    followers += followerDelta;
    metrics.push({
      date,
      reach,
      impressions,
      engagement,
      followers,
      followerDelta,
      posts: dayPosts.length,
      profileVisits: Math.round(reach * rng.float(0.025, 0.045)),
    });
  }
  // Calibrate final follower count to workspace.followers
  const diff = demoWorkspace.followers - followers;
  return metrics.map((m, i) => ({ ...m, followers: m.followers + Math.round((diff * i) / totalDays) }));
}

/* ---------------------------------------------------------------------------------------------- */
/* Trends                                                                                           */
/* ---------------------------------------------------------------------------------------------- */

function labelFor(score: number, growth: number, competition: number): TrendLabel {
  if (growth >= 60 && score >= 70) return "Exploding";
  if (competition <= 35 && growth >= 25) return "Early Opportunity";
  if (growth >= 30) return "Growing";
  return "Rising";
}

function opportunity(score: number, growth: number, competition: number, relevance: number) {
  const g = clamp(growth / 90, 0, 1) * 100;
  return Math.round(clamp(score * 0.3 + g * 0.25 + (100 - competition) * 0.2 + relevance * 0.25, 0, 100));
}

function history(rng: ReturnType<typeof createRng>, end: number, growth: number) {
  const out: number[] = [];
  const v = end / (1 + growth / 100) ** 2.2;
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const target = v + (end - v) * Math.pow(t, growth > 50 ? 2.4 : 1.4);
    out.push(Math.round(clamp(target * clamp(rng.gauss(1, 0.06), 0.85, 1.15), 2, 100)));
  }
  out[11] = Math.round(end);
  return out;
}

export function generateTrends(): Trend[] {
  const rng = createRng(4242);
  const raw: Omit<Trend, "id" | "label" | "opportunityScore" | "history">[] = [
    { name: "Dentist reacts to DIY dental hacks", type: "format", description: "Dentists stitching or reacting to viral DIY whitening, filing and 'home braces' hacks. Strong authority + shock-value hook.", trendScore: 88, growthRate: 74, competition: 42, industryRelevance: 96, volume: 42000, platforms: ["instagram", "youtube"], contentIdeas: ["React to 'lemon + baking soda' whitening hack", "Rate 5 viral tooth hacks from safe to dangerous", "Stitch the 'nail file teeth' trend with a real enamel demo"], relatedHashtags: ["dentistreacts", "dentaltiktok", "dentalhacks"] },
    { name: "Satisfying scaling / cleaning ASMR", type: "format", description: "Close-up tartar removal and polishing clips with ASMR audio. Consistently high watch-time on Reels.", trendScore: 84, growthRate: 38, competition: 68, industryRelevance: 92, volume: 61000, platforms: ["instagram", "youtube"], contentIdeas: ["30-second scaling with no voice-over, ASMR only", "Before/after split screen of a 10-year tartar case", "'Guess how long since last cleaning' quiz"], relatedHashtags: ["satisfying", "teethcleaning", "dentalasmr"] },
    { name: "Wedding season smile makeover", type: "seasonal", description: "Pre-wedding whitening, veneers and aligner enquiries spike from October to February in North India.", trendScore: 76, growthRate: 52, competition: 45, industryRelevance: 90, volume: 18500, platforms: ["instagram", "facebook"], peakWindow: "Oct – Feb", contentIdeas: ["Bride's 60-day smile plan timeline", "Whitening vs veneers for the wedding week", "Groom smile makeover before/after"], relatedHashtags: ["weddingseason", "bridalsmile", "smilemakeover"] },
    { name: "Invisible aligners cost transparency", type: "topic", description: "Users search for real aligner prices and 'is it worth it' stories. Pricing-honest content ranks and converts.", trendScore: 79, growthRate: 44, competition: 38, industryRelevance: 94, volume: 23000, platforms: ["youtube", "instagram"], contentIdeas: ["Aligners in Varanasi: honest cost breakdown", "Aligners vs braces: 12-month total cost", "What's included in your aligner package (and what's not)"], relatedHashtags: ["aligners", "invisalign", "alignercost"] },
    { name: "#OralHealthMonth", type: "hashtag", description: "Campaign hashtag adopted by clinics and toothpaste brands. Good reach lift for educational carousels.", trendScore: 64, growthRate: 28, competition: 55, industryRelevance: 85, volume: 9800, platforms: ["instagram", "linkedin", "facebook"], peakWindow: "Oct", contentIdeas: ["30-day oral health checklist carousel", "Daily 15-second tips series", "Myth vs fact story series"], relatedHashtags: ["oralhealthmonth", "oralhealth", "dentalawareness"] },
    { name: "Kids dental anxiety & first visit", type: "topic", description: "Parents searching how to prepare children for a dentist visit. Low competition locally, high save rate.", trendScore: 71, growthRate: 33, competition: 26, industryRelevance: 88, volume: 12400, platforms: ["instagram", "facebook", "youtube"], contentIdeas: ["First visit walkthrough from a 5-year-old's POV", "3 phrases parents should never say before a dentist visit", "Tour of our kids' corner"], relatedHashtags: ["kidsdentist", "pediatricdentistry", "dentalanxiety"] },
    { name: "Oil pulling & Ayurvedic oral care", type: "topic", description: "Traditional oral care practices trending in India. Dentists weighing in with evidence-based takes gain trust.", trendScore: 68, growthRate: 61, competition: 30, industryRelevance: 80, volume: 15700, platforms: ["instagram", "youtube"], contentIdeas: ["Dentist tries oil pulling for 7 days", "Neem datun vs toothbrush: the science", "What Ayurveda gets right (and wrong) about teeth"], relatedHashtags: ["oilpulling", "ayurveda", "naturaloralcare"] },
    { name: "Dental implants for seniors", type: "industry", description: "Ageing population + increased awareness; family members research on behalf of parents. High-intent topic.", trendScore: 66, growthRate: 22, competition: 48, industryRelevance: 91, volume: 8900, platforms: ["youtube", "facebook"], contentIdeas: ["Implants at 65: is it too late?", "Dentures vs implants: 5-year comparison", "Son's story: getting implants for my father"], relatedHashtags: ["dentalimplants", "seniordentalcare", "dentures"] },
    { name: "Day-in-the-life clinic vlogs", type: "format", description: "Fast-cut POV vlogs from clinics humanise the brand. Works well for recruiting and trust-building.", trendScore: 72, growthRate: 35, competition: 52, industryRelevance: 78, volume: 27000, platforms: ["instagram", "youtube"], contentIdeas: ["POV: you're the receptionist at 9am", "What a dentist eats in a day (yes, really)", "Sterilisation room tour"], relatedHashtags: ["dayinthelife", "dentistlife", "clinicvlog"] },
    { name: "Mouth tape & sleep breathing", type: "topic", description: "Sleep-health crossover trend; dentists explaining mouth-breathing, snoring and bruxism get high shares.", trendScore: 74, growthRate: 82, competition: 33, industryRelevance: 72, volume: 19800, platforms: ["instagram", "youtube"], contentIdeas: ["Should you tape your mouth at night? Dentist's view", "Signs you're a mouth breather (from your teeth)", "Night guard vs mouth tape"], relatedHashtags: ["mouthtaping", "sleephealth", "bruxism"] },
    { name: "#DentalMythMonday", type: "hashtag", description: "Weekly myth-busting series hashtag; series format drives return viewership and comments.", trendScore: 58, growthRate: 18, competition: 24, industryRelevance: 87, volume: 4300, platforms: ["instagram", "linkedin"], contentIdeas: ["'Sugar-free means safe' myth", "'Baby teeth don't matter' myth", "'Whitening damages enamel' myth"], relatedHashtags: ["dentalmythmonday", "mythbusting", "dentalfacts"] },
    { name: "Diwali & festive sweets dental care", type: "seasonal", description: "Festive sugar spike drives cavity and sensitivity questions. Plan content 2-3 weeks before Diwali.", trendScore: 62, growthRate: 47, competition: 40, industryRelevance: 89, volume: 7600, platforms: ["instagram", "facebook"], peakWindow: "Late Oct – Nov", contentIdeas: ["Eat mithai without the cavity: 3 rules", "Post-Diwali sensitivity checklist", "Festive family dental checkup offer"], relatedHashtags: ["diwali", "festivedentalcare", "sweets"] },
  ];

  return raw.map((t, i) => ({
    ...t,
    id: `trend_${String(i + 1).padStart(2, "0")}`,
    label: labelFor(t.trendScore, t.growthRate, t.competition),
    opportunityScore: opportunity(t.trendScore, t.growthRate, t.competition, t.industryRelevance),
    history: history(rng, t.trendScore, t.growthRate),
  }));
}

/* ---------------------------------------------------------------------------------------------- */
/* Competitors                                                                                      */
/* ---------------------------------------------------------------------------------------------- */

const COMPETITOR_POST_TITLES: Record<string, string[]> = {
  educational: ["How to stop tooth sensitivity fast", "Signs of gum disease you ignore", "Brushing mistakes 90% of people make", "Baby teeth care basics", "What causes yellow teeth?"],
  promotional: ["Festive whitening offer", "Free consultation this week", "New branch opening", "Braces EMI plans available", "Family checkup package"],
  "before-after": ["Smile makeover reveal", "Aligner transformation", "Veneers before & after", "Full mouth rehab case"],
  testimonial: ["Patient shares implant experience", "Happy patient after root canal", "Mom reviews our kids' dentist"],
  "behind-the-scenes": ["Clinic tour", "Meet our team", "Sterilisation process"],
  trend: ["Dentist reacts to viral hack", "Satisfying tartar removal", "Trending audio: dental edition"],
  faq: ["Root canal cost explained", "Is implant painful?", "How long do braces take?"],
  "myth-busting": ["Charcoal toothpaste myth", "Whitening damages teeth?", "Sugar-free is safe?"],
  community: ["Dental camp at school", "Team celebration", "Thank you followers"],
};

export function generateCompetitors(): Competitor[] {
  const rng = createRng(9090);
  const defs: Array<Pick<Competitor, "name" | "handle" | "platform" | "location" | "followers" | "postsPerWeek" | "avgEngagementRate" | "trendAdoption" | "topTopics" | "color"> & { growth: number; formatMix: Record<ContentFormat, number>; categoryMix: Partial<Record<ContentCategory, number>> }> = [
    { name: "Dentzz Varanasi", handle: "@dentzz.varanasi", platform: "instagram", location: "Sigra, Varanasi", followers: 31200, postsPerWeek: 6.5, avgEngagementRate: 4.1, trendAdoption: 82, topTopics: ["Smile makeovers", "Aligners", "Satisfying cleaning", "Offers"], color: "#f472b6", growth: 0.42, formatMix: { reel: 62, carousel: 14, image: 18, video: 4, story: 2, text: 0 }, categoryMix: { "before-after": 28, promotional: 24, trend: 18, educational: 14, testimonial: 10, "behind-the-scenes": 6 } },
    { name: "Kashi Dental Care", handle: "@kashidentalcare", platform: "instagram", location: "Lanka, Varanasi", followers: 14800, postsPerWeek: 3.2, avgEngagementRate: 5.6, trendAdoption: 46, topTopics: ["Kids dentistry", "Gum health", "Patient stories"], color: "#38bdf8", growth: 0.28, formatMix: { reel: 38, carousel: 30, image: 26, video: 4, story: 2, text: 0 }, categoryMix: { educational: 34, testimonial: 20, promotional: 16, "behind-the-scenes": 14, faq: 10, community: 6 } },
    { name: "Ganga Smile Studio", handle: "@gangasmilestudio", platform: "instagram", location: "Bhelupur, Varanasi", followers: 22600, postsPerWeek: 5.1, avgEngagementRate: 3.4, trendAdoption: 71, topTopics: ["Veneers", "Whitening", "Wedding smiles", "Reels trends"], color: "#fb923c", growth: 0.35, formatMix: { reel: 70, carousel: 8, image: 16, video: 4, story: 2, text: 0 }, categoryMix: { "before-after": 32, trend: 22, promotional: 22, educational: 10, testimonial: 8, community: 6 } },
    { name: "Dr. Mehta's Dental Clinic", handle: "@drmehtadental", platform: "youtube", location: "Mahmoorganj, Varanasi", followers: 9400, postsPerWeek: 1.8, avgEngagementRate: 6.8, trendAdoption: 28, topTopics: ["Implants", "Root canal", "Cost explainers", "Seniors"], color: "#34d399", growth: 0.22, formatMix: { reel: 12, carousel: 6, image: 10, video: 68, story: 0, text: 4 }, categoryMix: { faq: 36, educational: 30, testimonial: 14, promotional: 10, "myth-busting": 10 } },
    { name: "Bright32 Dental", handle: "@bright32dental", platform: "instagram", location: "Cantonment, Varanasi", followers: 7100, postsPerWeek: 4.4, avgEngagementRate: 2.9, trendAdoption: 58, topTopics: ["Offers", "Braces", "Clinic updates"], color: "#a78bfa", growth: 0.18, formatMix: { reel: 44, carousel: 12, image: 38, video: 2, story: 4, text: 0 }, categoryMix: { promotional: 40, educational: 18, trend: 14, "before-after": 12, community: 10, testimonial: 6 } },
  ];

  return defs.map((d, i) => {
    const followerHistory: number[] = [];
    const startF = d.followers / (1 + d.growth);
    for (let w = 0; w < 26; w++) {
      const t = w / 25;
      followerHistory.push(Math.round(startF + (d.followers - startF) * Math.pow(t, 1.15) * clamp(rng.gauss(1, 0.02), 0.95, 1.05)));
    }
    followerHistory[25] = d.followers;

    const catEntries = Object.entries(d.categoryMix) as [ContentCategory, number][];
    const recentPosts: CompetitorPost[] = Array.from({ length: 8 }, (_, k) => {
      const cat = rng.pick(catEntries.flatMap(([c, w]) => Array(Math.max(1, Math.round(w / 8))).fill(c)));
      const titles = COMPETITOR_POST_TITLES[cat] ?? COMPETITOR_POST_TITLES.educational;
      const format: ContentFormat = d.platform === "youtube" ? (rng.chance(0.7) ? "video" : "reel") : rng.chance(d.formatMix.reel / 100) ? "reel" : rng.chance(0.5) ? "carousel" : "image";
      const reach = Math.round(d.followers * clamp(rng.gauss(0.45, 0.2), 0.08, 1.6) * (format === "reel" ? 1.4 : 1));
      const er = clamp(rng.gauss(d.avgEngagementRate, 1.4), 0.6, 14);
      const eng = Math.round(reach * (er / 100));
      return {
        id: `cpost_${i}_${k}`,
        title: rng.pick(titles),
        format,
        category: cat,
        platform: d.platform,
        publishedAt: addDays(DEMO_TODAY, -rng.int(k * 3, k * 3 + 4)),
        likes: Math.round(eng * 0.78),
        comments: Math.round(eng * 0.08),
        shares: Math.round(eng * 0.14),
        reach,
        engagementRate: round(er, 1),
      };
    }).sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1));

    const avgReach = Math.round(recentPosts.reduce((s, p) => s + p.reach, 0) / recentPosts.length);

    return {
      id: `comp_${i + 1}`,
      workspaceId: DEMO_WORKSPACE_ID,
      name: d.name,
      handle: d.handle,
      platform: d.platform,
      location: d.location,
      followers: d.followers,
      followerHistory,
      postsPerWeek: d.postsPerWeek,
      avgEngagementRate: d.avgEngagementRate,
      avgReach,
      topTopics: d.topTopics,
      formatMix: d.formatMix,
      categoryMix: d.categoryMix,
      trendAdoption: d.trendAdoption,
      recentPosts,
      color: d.color,
      addedAt: addDays(DEMO_TODAY, -rng.int(20, 120)),
    };
  });
}

/* ---------------------------------------------------------------------------------------------- */
/* Calendar                                                                                         */
/* ---------------------------------------------------------------------------------------------- */

export function generateCalendar(posts: Post[]): CalendarItem[] {
  const rng = createRng(1313);
  const items: CalendarItem[] = [];

  // Past published posts (last 45 days) show on the calendar as "published"
  posts
    .filter((p) => daysBetween(p.publishedAt.slice(0, 10), DEMO_TODAY) <= 45)
    .forEach((p) => {
      items.push({
        id: `cal_${p.id}`,
        workspaceId: DEMO_WORKSPACE_ID,
        title: p.title,
        date: p.publishedAt.slice(0, 10),
        time: p.publishedAt.slice(11, 16),
        platform: p.platform,
        format: p.format,
        category: p.category,
        status: "published",
        predictedScore: p.performanceScore,
        source: "manual",
      });
    });

  const upcoming: Array<[number, string, Platform, ContentFormat, ContentCategory, CalendarItem["status"], CalendarItem["source"]]> = [
    [1, "Dentist reacts: 'lemon whitening' hack", "instagram", "reel", "trend", "scheduled", "trend"],
    [2, "Why your gums bleed — 3 causes", "instagram", "reel", "educational", "scheduled", "ai"],
    [3, "Aligner case: month 6 reveal", "instagram", "carousel", "before-after", "ready", "manual"],
    [4, "Kids' first visit walkthrough", "facebook", "video", "behind-the-scenes", "draft", "ai"],
    [6, "Implant cost in Varanasi — honest guide", "youtube", "video", "faq", "draft", "ai"],
    [7, "Mouth tape: dentist's honest opinion", "instagram", "reel", "trend", "idea", "trend"],
    [9, "Teacher's Day community post", "facebook", "image", "community", "idea", "manual"],
    [10, "Sensitive teeth after coffee?", "instagram", "reel", "educational", "idea", "ai"],
    [12, "Patient story: dental anxiety", "instagram", "reel", "testimonial", "idea", "manual"],
    [14, "Wedding season smile plan (60 days)", "instagram", "carousel", "promotional", "idea", "trend"],
    [16, "Charcoal toothpaste: myth or magic?", "instagram", "reel", "myth-busting", "idea", "ai"],
    [19, "Satisfying scaling ASMR", "instagram", "reel", "trend", "idea", "trend"],
    [21, "Braces vs aligners cost table", "youtube", "video", "educational", "idea", "ai"],
    [24, "Meet Dr. Ananya — kids' dentist Q&A", "instagram", "reel", "behind-the-scenes", "idea", "manual"],
    [27, "Oral Health Month kickoff checklist", "instagram", "carousel", "educational", "idea", "trend"],
  ];

  upcoming.forEach(([offset, title, platform, format, category, status, source], i) => {
    items.push({
      id: `cal_up_${i + 1}`,
      workspaceId: DEMO_WORKSPACE_ID,
      title,
      date: addDays(DEMO_TODAY, offset),
      time: rng.pick(["11:00", "12:30", "18:00", "19:30", "20:00"]),
      platform,
      format,
      category,
      status,
      predictedScore: rng.int(58, 92),
      source,
    });
  });

  return items;
}

/* ---------------------------------------------------------------------------------------------- */
/* Bundle                                                                                           */
/* ---------------------------------------------------------------------------------------------- */

export interface DemoDataset {
  workspace: Workspace;
  posts: Post[];
  metrics: DailyMetric[];
  trends: Trend[];
  competitors: Competitor[];
  calendar: CalendarItem[];
}

let cached: DemoDataset | null = null;

export function getDemoDataset(): DemoDataset {
  if (cached) return cached;
  const posts = generatePosts();
  cached = {
    workspace: demoWorkspace,
    posts,
    metrics: generateDailyMetrics(posts),
    trends: generateTrends(),
    competitors: generateCompetitors(),
    calendar: generateCalendar(posts),
  };
  return cached;
}
