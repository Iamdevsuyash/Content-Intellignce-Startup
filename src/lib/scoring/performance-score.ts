/**
 * Heuristic, explainable Content Performance Score (0–100).
 *
 * Factors (weights sum to 1):
 *   Hook Strength       0.22
 *   Trend Score         0.18
 *   Industry Relevance  0.15
 *   Audience Interest   0.15
 *   Competition         0.10  (inverted: less competition = better)
 *   Format              0.12
 *   Posting Time        0.08
 */
import type { ContentCategory, ContentFormat, Industry, Platform, Trend } from "@/lib/types";
import { applyCalibration, calibrationNote, type Calibration, type CalibrationApplied } from "./calibration";

export interface ScoreInput {
  idea: string;
  hook?: string;
  platform: Platform;
  format: ContentFormat;
  category?: ContentCategory;
  industry: Industry;
  postingHour?: number; // 0-23
  postingDay?: number; // 0-6 (Sun-Sat)
  trends?: Trend[];
  /** Historic per-category / per-format engagement multipliers from the account, if available. */
  accountSignals?: {
    categoryLift?: Partial<Record<ContentCategory, number>>; // 1.0 = average
    formatLift?: Partial<Record<ContentFormat, number>>;
    bestHours?: number[];
  };
  /**
   * This workspace's correction, fitted from past predictions against outcomes (see calibration.ts).
   * The factor weights stay the editorial prior; this only nudges the finished score. Omit for the raw heuristic.
   */
  calibration?: Calibration;
}

export interface ScoreFactor {
  key: "hook" | "trend" | "relevance" | "audience" | "competition" | "format" | "timing";
  label: string;
  score: number; // 0-100
  weight: number;
  contribution: number; // weighted points
  explanation: string;
  suggestion?: string;
}

export interface ScoreResult {
  /** The score to show: `rawScore` with the workspace's calibration applied, when there is one. */
  score: number;
  /** The heuristic's own score, the sum of the factor contributions. This is what is stored to learn from. */
  rawScore: number;
  /** Set only when calibration is applied; says by how much it moved this score and from how many posts. */
  calibration?: CalibrationApplied;
  grade: "A" | "B" | "C" | "D";
  factors: ScoreFactor[];
  matchedTrends: { id: string; name: string; similarity: number }[];
  expectedReach: { low: number; mid: number; high: number };
  expectedEngagementRate: number;
  viralityProbability: number;
  improvements: string[];
}

const WEIGHTS = { hook: 0.22, trend: 0.18, relevance: 0.15, audience: 0.15, competition: 0.1, format: 0.12, timing: 0.08 } as const;

const HOOK_PATTERNS: { re: RegExp; pts: number; why: string }[] = [
  { re: /^\s*(\d+|five|three|seven|ten)\s+(signs|ways|mistakes|things|reasons|tips|foods|myths)/i, pts: 18, why: "Numbered list hook sets clear expectations" },
  { re: /\?(\s|$)/, pts: 12, why: "Question hook invites curiosity" },
  { re: /\b(why|how|what happens|secret|truth|never|stop|mistake|wrong|dangerous|honest)\b/i, pts: 14, why: "Curiosity / stakes keyword present" },
  { re: /\b(dentist|doctor|expert|reacts?|explains?|tries|tested)\b/i, pts: 10, why: "Authority framing builds trust" },
  { re: /\b(before|after|transformation|reveal|makeover)\b/i, pts: 12, why: "Transformation promise is highly clickable" },
  { re: /\b(you|your)\b/i, pts: 8, why: "Direct address to the viewer" },
  { re: /\b(free|offer|discount|% off|sale)\b/i, pts: -8, why: "Promotional framing lowers organic reach" },
  { re: /\b(in \d+ (seconds|minutes)|quick|fast|instantly|tonight)\b/i, pts: 8, why: "Time-bound payoff promise" },
  { re: /\b(viral|trend|hack|myth)\b/i, pts: 8, why: "Trend / myth framing" },
];

const FORMAT_BASE: Record<Platform, Record<ContentFormat, number>> = {
  instagram: { reel: 92, carousel: 78, image: 52, story: 40, video: 70, text: 25 },
  facebook: { reel: 80, carousel: 62, image: 60, story: 38, video: 78, text: 45 },
  youtube: { reel: 84, carousel: 20, image: 25, story: 15, video: 90, text: 10 },
  linkedin: { reel: 55, carousel: 85, image: 62, story: 20, video: 68, text: 74 },
};

const CATEGORY_AUDIENCE: Record<ContentCategory, number> = {
  educational: 84,
  "myth-busting": 86,
  "before-after": 88,
  trend: 82,
  faq: 76,
  testimonial: 64,
  "behind-the-scenes": 62,
  community: 48,
  promotional: 38,
};

const INDUSTRY_KEYWORDS: Record<Industry, string[]> = {
  "healthcare-dental": ["tooth", "teeth", "dental", "dentist", "gum", "braces", "aligner", "implant", "cavity", "whitening", "root canal", "smile", "floss", "brush", "oral", "veneer", "enamel", "mouth", "crown", "filling"],
  "healthcare-clinic": ["doctor", "clinic", "health", "symptom", "patient", "treatment", "checkup", "medicine", "care"],
  "healthcare-skin": ["skin", "hair", "acne", "pimple", "dandruff", "hair fall", "sunscreen", "pigmentation", "rash", "dermatologist", "त्वचा", "बाल", "मुंहासे", "डैंड्रफ़"],
  "healthcare-physician": ["fever", "cold", "cough", "flu", "diabetes", "sugar", "blood pressure", "bp", "infection", "checkup", "symptom", "बुखार", "खांसी", "शुगर", "जांच"],
  "healthcare-physio": ["physio", "physiotherapy", "back pain", "neck pain", "knee", "joint", "posture", "exercise", "stretch", "sciatica", "slip disc", "rehab", "injury", "कमर दर्द", "घुटने", "व्यायाम"],
  "healthcare-homeopathy": ["homeopathy", "homoeopathy", "allergy", "cold", "digestion", "acidity", "migraine", "skin", "hair fall", "sleep", "होम्योपैथी", "एलर्जी", "पाचन"],
  "healthcare-ayurveda": ["ayurveda", "ayurvedic", "dinacharya", "ritucharya", "panchakarma", "digestion", "herbs", "routine", "diet", "आयुर्वेद", "दिनचर्या", "पाचन"],
  fitness: ["workout", "gym", "fitness", "protein", "muscle", "weight", "cardio", "exercise", "diet"],
  beauty: ["skin", "skincare", "glow", "hair", "makeup", "acne", "serum", "beauty"],
  "real-estate": ["home", "property", "flat", "apartment", "buy", "rent", "investment", "plot"],
  education: ["learn", "course", "exam", "study", "student", "class", "teacher", "skill"],
  restaurant: ["food", "recipe", "menu", "chef", "taste", "dish", "restaurant", "cafe"],
  "personal-brand": ["story", "journey", "lesson", "growth", "mindset", "career", "founder"],
  ecommerce: ["product", "unboxing", "review", "shop", "order", "brand", "launch"],
  finance: ["money", "invest", "tax", "savings", "loan", "sip", "mutual fund", "budget"],
};

function clamp(n: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, n));
}

function tokens(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s#]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

export function scoreHook(text: string): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let pts = 38;
  const first = text.split(/[.\n!]/)[0] ?? text;
  for (const p of HOOK_PATTERNS) {
    if (p.re.test(first)) {
      pts += p.pts;
      if (p.pts > 0) reasons.push(p.why);
      else reasons.push(p.why);
    }
  }
  const words = first.trim().split(/\s+/).length;
  if (words >= 5 && words <= 12) {
    pts += 8;
    reasons.push("Hook length is scannable (5–12 words)");
  } else if (words > 18) {
    pts -= 8;
    reasons.push("Hook is long; trim to under 12 words");
  }
  return { score: Math.round(clamp(pts)), reasons };
}

export function matchTrends(text: string, trends: Trend[]) {
  const t = new Set(tokens(text));
  return trends
    .map((tr) => {
      const bag = new Set([...tokens(tr.name), ...tokens(tr.description), ...tr.relatedHashtags.map((h) => h.toLowerCase())]);
      let hits = 0;
      for (const w of t) if (bag.has(w)) hits++;
      const similarity = clamp((hits / Math.max(3, Math.min(t.size, 8))) * 100);
      return { id: tr.id, name: tr.name, similarity: Math.round(similarity), trend: tr };
    })
    .filter((m) => m.similarity >= 20)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 3);
}

export function computePerformanceScore(input: ScoreInput): ScoreResult {
  const text = `${input.hook ?? ""} ${input.idea}`.trim();
  const factors: ScoreFactor[] = [];
  const improvements: string[] = [];

  // 1. Hook strength
  const hook = scoreHook(input.hook?.trim() || input.idea);
  factors.push({
    key: "hook",
    label: "Hook Strength",
    score: hook.score,
    weight: WEIGHTS.hook,
    contribution: hook.score * WEIGHTS.hook,
    explanation: hook.reasons.slice(0, 3).join(". ") || "Hook uses no recognised curiosity or authority pattern",
    suggestion: hook.score < 65 ? "Open with a number, a question, or a 'dentist explains' authority frame." : undefined,
  });
  if (hook.score < 65) improvements.push("Rewrite the first line as a numbered or question hook, e.g. '3 signs your gums are in trouble'.");

  // 2. Trend relevance
  const matched = matchTrends(text, input.trends ?? []);
  const trendScore = matched.length
    ? clamp(matched.reduce((s, m) => s + m.trend.trendScore * (m.similarity / 100), 0) / matched.length + 35)
    : 32;
  factors.push({
    key: "trend",
    label: "Trend Relevance",
    score: Math.round(trendScore),
    weight: WEIGHTS.trend,
    contribution: trendScore * WEIGHTS.trend,
    explanation: matched.length ? `Aligned with ${matched.map((m) => `"${m.name}"`).join(", ")}` : "No active trend matched; content relies on evergreen interest",
    suggestion: matched.length ? undefined : "Tie the idea to a rising trend such as a reaction or myth-busting format.",
  });
  if (!matched.length) improvements.push("Anchor the idea to a live trend (e.g. 'Dentist reacts…' or a seasonal hook) to lift discovery.");

  // 3. Industry relevance
  const kws = INDUSTRY_KEYWORDS[input.industry] ?? [];
  const lower = text.toLowerCase();
  const kwHits = kws.filter((k) => lower.includes(k)).length;
  const relevance = clamp(35 + kwHits * 16);
  factors.push({
    key: "relevance",
    label: "Industry Relevance",
    score: Math.round(relevance),
    weight: WEIGHTS.relevance,
    contribution: relevance * WEIGHTS.relevance,
    explanation: kwHits ? `${kwHits} industry keyword${kwHits > 1 ? "s" : ""} detected` : "Few industry-specific terms; the algorithm may not classify this for your niche",
    suggestion: kwHits < 2 ? "Mention the specific treatment or problem by name." : undefined,
  });
  if (kwHits < 2) improvements.push("Name the specific problem or treatment so the platform associates the post with your niche.");

  // 4. Audience interest
  const category = input.category ?? inferCategory(text);
  const lift = input.accountSignals?.categoryLift?.[category] ?? 1;
  const audience = clamp(CATEGORY_AUDIENCE[category] * clamp(lift, 0.6, 1.4));
  factors.push({
    key: "audience",
    label: "Audience Interest",
    score: Math.round(audience),
    weight: WEIGHTS.audience,
    contribution: audience * WEIGHTS.audience,
    explanation: `Classified as ${category.replace("-", " ")}; this category ${lift > 1.05 ? "over-performs" : lift < 0.95 ? "under-performs" : "performs at average"} on your account`,
    suggestion: category === "promotional" ? "Lead with value first, promotion last (80/20 rule)." : undefined,
  });
  if (category === "promotional") improvements.push("Wrap the promotion inside an educational angle — value first, offer in the CTA.");

  // 5. Competition (inverted)
  const compRaw = matched.length ? matched.reduce((s, m) => s + m.trend.competition, 0) / matched.length : 50;
  const competition = clamp(100 - compRaw);
  factors.push({
    key: "competition",
    label: "Competition",
    score: Math.round(competition),
    weight: WEIGHTS.competition,
    contribution: competition * WEIGHTS.competition,
    explanation: compRaw > 60 ? "Topic is saturated; differentiation needed" : compRaw < 40 ? "Low competition — an early-mover advantage" : "Moderate competition in this topic",
    suggestion: compRaw > 60 ? "Add a local Varanasi angle or a personal patient story to stand out." : undefined,
  });

  // 6. Format
  const fLift = input.accountSignals?.formatLift?.[input.format] ?? 1;
  const format = clamp(FORMAT_BASE[input.platform][input.format] * clamp(fLift, 0.7, 1.3));
  factors.push({
    key: "format",
    label: "Format Fit",
    score: Math.round(format),
    weight: WEIGHTS.format,
    contribution: format * WEIGHTS.format,
    explanation: `${input.format} on ${input.platform} ${format >= 75 ? "is a top-performing format" : format >= 55 ? "performs moderately" : "under-performs"}`,
    suggestion: format < 60 ? `Consider a ${bestFormat(input.platform)} instead.` : undefined,
  });
  if (format < 60) improvements.push(`Switch to a ${bestFormat(input.platform)} — it has the highest reach potential on ${input.platform}.`);

  // 7. Posting time
  const hour = input.postingHour ?? 19;
  const best = input.accountSignals?.bestHours ?? [18, 19, 20, 21];
  let timing = 55;
  if (best.includes(hour)) timing = 90;
  else if (hour >= 11 && hour <= 13) timing = 72;
  else if (hour >= 7 && hour <= 10) timing = 62;
  else if (hour >= 0 && hour <= 6) timing = 25;
  if (input.postingDay !== undefined && [0, 6].includes(input.postingDay)) timing = clamp(timing + 5);
  factors.push({
    key: "timing",
    label: "Posting Time",
    score: timing,
    weight: WEIGHTS.timing,
    contribution: timing * WEIGHTS.timing,
    explanation: best.includes(hour) ? `${fmtHour(hour)} is inside your audience's peak window` : `${fmtHour(hour)} is outside the peak window (${fmtHour(best[0])}–${fmtHour(best[best.length - 1] + 1)})`,
    suggestion: best.includes(hour) ? undefined : `Schedule between ${fmtHour(best[0])} and ${fmtHour(best[best.length - 1] + 1)}.`,
  });
  if (!best.includes(hour)) improvements.push(`Post between ${fmtHour(best[0])} and ${fmtHour(best[best.length - 1] + 1)} when your followers are most active.`);

  const rawScore = Math.round(clamp(factors.reduce((s, f) => s + f.contribution, 0)));
  const { score, delta } = applyCalibration(rawScore, input.calibration);
  const grade = score >= 80 ? "A" : score >= 65 ? "B" : score >= 50 ? "C" : "D";

  // Expected reach: scale by score exponentially relative to account baseline
  const baseline = input.platform === "instagram" ? 9500 : input.platform === "youtube" ? 6000 : input.platform === "facebook" ? 4200 : 1500;
  const mult = Math.pow(2.6, (score - 55) / 20);
  const mid = Math.round(baseline * mult);
  const expectedReach = { low: Math.round(mid * 0.62), mid, high: Math.round(mid * 1.55) };
  const expectedEngagementRate = Math.round((2.2 + (score / 100) * 6.5 + (input.format === "carousel" ? 0.8 : 0)) * 10) / 10;
  const viralityProbability = Math.round(clamp(Math.pow(score / 100, 3.2) * 100 * (input.format === "reel" ? 1.15 : 0.85), 1, 92));

  const calibration = calibrationNote(input.calibration, delta);
  return {
    score,
    rawScore,
    ...(calibration ? { calibration } : {}),
    grade,
    factors,
    matchedTrends: matched.map(({ id, name, similarity }) => ({ id, name, similarity })),
    expectedReach,
    expectedEngagementRate,
    viralityProbability,
    improvements: improvements.slice(0, 4),
  };
}

export function inferCategory(text: string): ContentCategory {
  const t = text.toLowerCase();
  if (/before|after|transformation|makeover|reveal/.test(t)) return "before-after";
  if (/myth|truth|really|actually|safe\?|dangerous/.test(t)) return "myth-busting";
  if (/react|viral|trend|hack|tries|challenge/.test(t)) return "trend";
  if (/offer|discount|free|book|% off|sale|launch/.test(t)) return "promotional";
  if (/cost|price|how much|how long|what to expect|\?/.test(t)) return "faq";
  if (/story|review|patient|journey|experience/.test(t)) return "testimonial";
  if (/day in the life|behind|team|meet|tour|our clinic/.test(t)) return "behind-the-scenes";
  if (/thank|celebrat|community|milestone/.test(t)) return "community";
  return "educational";
}

function bestFormat(platform: Platform): ContentFormat {
  const entries = Object.entries(FORMAT_BASE[platform]) as [ContentFormat, number][];
  return entries.sort((a, b) => b[1] - a[1])[0][0];
}

function fmtHour(h: number) {
  const hh = ((h % 24) + 24) % 24;
  const suffix = hh >= 12 ? "PM" : "AM";
  const disp = hh % 12 === 0 ? 12 : hh % 12;
  return `${disp} ${suffix}`;
}
