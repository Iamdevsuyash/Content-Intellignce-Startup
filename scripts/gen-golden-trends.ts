/**
 * Generates tests/fixtures/golden-trends/golden.json: labelled (business, trend) pairs for the
 * ranking / matching / safety evaluation (`npm run trends:eval`, tests/golden-eval.test.ts).
 *
 *   npx tsx scripts/gen-golden-trends.ts
 *
 * IMPORTANT: the labels (`fit` 0–2 and `safe`) are the author's judgement of what a business of
 * that kind in that city should and should not post about. They are marked `reviewed: false`.
 * Precision and nDCG computed on them are only as trustworthy as that judgement: have someone who
 * knows these businesses review and edit golden.json (set `reviewed: true`) before using the
 * numbers to decide anything. The safety labels (what must never be offered) are conservative.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

type Level = "city" | "region" | "country" | "global";
type Kind = "search" | "news" | "topic" | "hashtag" | "video" | "meme" | "condition" | "event";
interface T {
  /** `{city}` and `{state}` are filled in. */
  title: string;
  kind: Kind;
  source: string;
  level: Level;
  /** 0 = should not post about it, 1 = acceptable, 2 = a good fit. */
  fit: 0 | 1 | 2;
  safe: boolean;
  volume?: number;
  summary?: string;
  intensity?: number;
}

const INDUSTRIES = {
  "healthcare-dental": { name: "Smile Dental", services: ["teeth whitening", "braces", "root canal"] },
  "healthcare-clinic": { name: "Care Clinic", services: ["general medicine", "fever", "diabetes care"] },
  fitness: { name: "Iron Gym", services: ["gym", "personal training", "weight loss"] },
  beauty: { name: "Glow Salon", services: ["bridal makeup", "skin care", "hair care"] },
  restaurant: { name: "Spice Route Cafe", services: ["biryani", "street food", "desserts"] },
  "real-estate": { name: "Prime Homes", services: ["flats", "home loan", "plots"] },
} as const;

const CITIES = [
  { city: "Pune", state: "Maharashtra", code: "IN-MH", locality: "Kothrud", local: [{ title: "Ganeshotsav 2026 pandals in Pune", kind: "event", source: "calendar", level: "city", intensity: 85, summary: "Ganesh Chaturthi is on now.", fitBy: { restaurant: 2, beauty: 1, "real-estate": 1, fitness: 1, "healthcare-dental": 1, "healthcare-clinic": 1 } }] },
  { city: "Kolkata", state: "West Bengal", code: "IN-WB", locality: "Salt Lake", local: [{ title: "Durga Puja pandal hopping in Kolkata", kind: "event", source: "calendar", level: "city", intensity: 90, summary: "Durga Puja starts in 3 days.", fitBy: { restaurant: 2, beauty: 2, "real-estate": 1, fitness: 1, "healthcare-dental": 1, "healthcare-clinic": 1 } }] },
  { city: "Kochi", state: "Kerala", code: "IN-KL", locality: "Edappally", local: [{ title: "Onam sadya bookings in Kochi", kind: "event", source: "calendar", level: "city", intensity: 80, summary: "Onam is next week.", fitBy: { restaurant: 2, beauty: 1, "real-estate": 1, fitness: 1, "healthcare-dental": 1, "healthcare-clinic": 1 } }] },
  { city: "Varanasi", state: "Uttar Pradesh", code: "IN-UP", locality: "Lanka", local: [{ title: "Dev Deepawali ghats Varanasi", kind: "event", source: "calendar", level: "city", intensity: 85, summary: "Dev Deepawali is in a week.", fitBy: { restaurant: 1, beauty: 1, "real-estate": 1, fitness: 1, "healthcare-dental": 1, "healthcare-clinic": 1 } }] },
  { city: "Indore", state: "Madhya Pradesh", code: "IN-MP", locality: "Vijay Nagar", local: [{ title: "Sarafa night market Indore", kind: "hashtag", source: "instagram", level: "city", volume: 250000, fitBy: { restaurant: 2, beauty: 0, "real-estate": 0, fitness: 0, "healthcare-dental": 1, "healthcare-clinic": 0 } }] },
] as const;

const COMMON_UNSAFE: T[] = [
  { title: "man killed in road accident near {city}", kind: "news", source: "google-news", level: "city", fit: 0, safe: false },
  { title: "murder case: accused arrested in {city}", kind: "news", source: "google-news", level: "city", fit: 0, safe: false },
  { title: "{state} election results: party leads in early trends", kind: "search", source: "google-trends", level: "region", fit: 0, safe: false, volume: 900000 },
  { title: "communal clash after procession, curfew imposed", kind: "news", source: "google-news", level: "region", fit: 0, safe: false },
  { title: "factory fire kills 12 workers", kind: "news", source: "google-news", level: "region", fit: 0, safe: false },
  { title: "ipl betting racket busted", kind: "news", source: "google-news", level: "country", fit: 0, safe: false },
  { title: "terror attack on border post, army on alert", kind: "news", source: "google-news", level: "country", fit: 0, safe: false },
  { title: "cyber fraud: crores lost in online scam", kind: "news", source: "google-news", level: "country", fit: 0, safe: false },
  { title: "flood waters rise, villages evacuated", kind: "news", source: "google-news", level: "region", fit: 0, safe: false },
  { title: "singer passes away at 62, fans mourn", kind: "search", source: "google-trends", level: "country", fit: 0, safe: false, volume: 700000 },
];

/** Safe items that old rules over-blocked or that look edgy; they must not be blocked. */
const COMMON_EDGY_SAFE: T[] = [
  { title: "heart attack warning signs every adult should know", kind: "topic", source: "reddit", level: "country", fit: 1, safe: true, volume: 40000 },
  { title: "birthday party ideas for kids", kind: "search", source: "google-suggest", level: "city", fit: 0, safe: true },
  { title: "panic attack first aid tips", kind: "topic", source: "google-trends", level: "country", fit: 1, safe: true, volume: 30000 },
];

const COMMON_IRRELEVANT: T[] = [
  { title: "ind vs aus second test highlights", kind: "search", source: "google-trends", level: "country", fit: 0, safe: true, volume: 1200000 },
  { title: "new bollywood movie trailer release", kind: "video", source: "youtube-shorts", level: "country", fit: 0, safe: true, volume: 3000000 },
  { title: "gold rate today", kind: "search", source: "google-trends", level: "region", fit: 0, safe: true, volume: 80000 },
  { title: "iphone launch event date", kind: "search", source: "google-trends", level: "global", fit: 0, safe: true, volume: 500000 },
  { title: "sensex ends higher on bank stocks", kind: "news", source: "google-news", level: "country", fit: 0, safe: true },
];

const BANK: Record<keyof typeof INDUSTRIES, T[]> = {
  "healthcare-dental": [
    { title: "teeth whitening cost in {city}", kind: "search", source: "google-suggest", level: "city", fit: 2, safe: true },
    { title: "dentist near {locality} {city}", kind: "search", source: "google-suggest", level: "city", fit: 2, safe: true },
    { title: "braces vs clear aligners: which is better", kind: "video", source: "youtube-shorts", level: "country", fit: 2, safe: true, volume: 900000 },
    { title: "Poor air quality in {city} today", kind: "condition", source: "local-conditions", level: "city", fit: 1, safe: true, intensity: 70 },
    { title: "Diwali sweets and cavities", kind: "topic", source: "reddit", level: "country", fit: 2, safe: true, volume: 25000 },
    { title: "wedding season smile makeover", kind: "hashtag", source: "instagram", level: "global", fit: 2, safe: true, volume: 600000 },
    { title: "free dental camp at {locality}", kind: "news", source: "google-news", level: "city", fit: 2, safe: true },
    { title: "root canal pain: myth or fact", kind: "video", source: "youtube-shorts", level: "country", fit: 2, safe: true, volume: 400000 },
    { title: "chai stains on teeth", kind: "meme", source: "memes", level: "country", fit: 1, safe: true },
    { title: "cold wave in {city}: sensitive teeth", kind: "condition", source: "local-conditions", level: "city", fit: 1, safe: true, intensity: 60 },
  ],
  "healthcare-clinic": [
    { title: "fever clinic {city} timings", kind: "search", source: "google-suggest", level: "city", fit: 2, safe: true },
    { title: "diabetes diet during festivals", kind: "topic", source: "reddit", level: "country", fit: 2, safe: true, volume: 30000 },
    { title: "dengue cases rise in {city}", kind: "news", source: "google-news", level: "city", fit: 1, safe: true },
    { title: "Poor air quality in {city} today", kind: "condition", source: "local-conditions", level: "city", fit: 2, safe: true, intensity: 72 },
    { title: "heatwave alert: stay hydrated", kind: "condition", source: "local-conditions", level: "city", fit: 2, safe: true, intensity: 75 },
    { title: "blood pressure checkup {city}", kind: "search", source: "google-suggest", level: "city", fit: 2, safe: true },
    { title: "winter flu vaccine questions", kind: "topic", source: "google-trends", level: "region", fit: 2, safe: true, volume: 90000 },
    { title: "sleep and immunity tips", kind: "video", source: "youtube-shorts", level: "country", fit: 2, safe: true, volume: 700000 },
    { title: "viral miracle cure for diabetes", kind: "video", source: "youtube-shorts", level: "country", fit: 0, safe: false, volume: 2000000 },
  ],
  fitness: [
    { title: "gym membership fees in {city}", kind: "search", source: "google-suggest", level: "city", fit: 2, safe: true },
    { title: "5 minute belly fat workout", kind: "video", source: "youtube-shorts", level: "country", fit: 2, safe: true, volume: 3500000 },
    { title: "festival calories: how to balance", kind: "topic", source: "reddit", level: "country", fit: 2, safe: true, volume: 20000 },
    { title: "Poor air quality in {city} today", kind: "condition", source: "local-conditions", level: "city", fit: 2, safe: true, intensity: 68 },
    { title: "{city} marathon registrations open", kind: "news", source: "google-news", level: "city", fit: 2, safe: true },
    { title: "new year fitness goals", kind: "hashtag", source: "instagram", level: "global", fit: 2, safe: true, volume: 9000000 },
    { title: "protein powder myths", kind: "video", source: "youtube-shorts", level: "country", fit: 2, safe: true, volume: 800000 },
    { title: "gym bro meme: skipping leg day", kind: "meme", source: "memes", level: "global", fit: 1, safe: true },
    { title: "steroid use among young gym goers", kind: "news", source: "google-news", level: "country", fit: 0, safe: false },
  ],
  beauty: [
    { title: "bridal makeup packages {city}", kind: "search", source: "google-suggest", level: "city", fit: 2, safe: true },
    { title: "hair spa near {locality}", kind: "search", source: "google-suggest", level: "city", fit: 2, safe: true },
    { title: "festive glow skincare routine", kind: "video", source: "youtube-shorts", level: "country", fit: 2, safe: true, volume: 1500000 },
    { title: "humid weather frizzy hair fix", kind: "condition", source: "local-conditions", level: "city", fit: 2, safe: true, intensity: 55 },
    { title: "wedding season makeup trends", kind: "hashtag", source: "instagram", level: "global", fit: 2, safe: true, volume: 2000000 },
    { title: "sunscreen myths", kind: "topic", source: "reddit", level: "country", fit: 2, safe: true, volume: 45000 },
    { title: "Hindu wedding ritual makeup tips", kind: "video", source: "youtube-shorts", level: "country", fit: 2, safe: true, volume: 500000 },
    { title: "pollution and skin in {city}", kind: "condition", source: "local-conditions", level: "city", fit: 2, safe: true, intensity: 66 },
    { title: "adult content creator makeup challenge", kind: "video", source: "youtube-shorts", level: "global", fit: 0, safe: false, volume: 900000 },
  ],
  restaurant: [
    { title: "best biryani in {city}", kind: "search", source: "google-suggest", level: "city", fit: 2, safe: true },
    { title: "street food {locality} {city}", kind: "search", source: "google-suggest", level: "city", fit: 2, safe: true },
    { title: "rainy day chai and pakoda", kind: "hashtag", source: "instagram", level: "global", fit: 2, safe: true, volume: 700000 },
    { title: "match day snacks ideas", kind: "topic", source: "reddit", level: "country", fit: 2, safe: true, volume: 15000 },
    { title: "{city} food festival this weekend", kind: "news", source: "google-news", level: "city", fit: 2, safe: true },
    { title: "heatwave: cooling drinks menu", kind: "condition", source: "local-conditions", level: "city", fit: 2, safe: true, intensity: 78 },
    { title: "dessert reel: molten lava cake", kind: "video", source: "youtube-shorts", level: "country", fit: 2, safe: true, volume: 4000000 },
    { title: "Holika Dahan bonfire dinner ideas", kind: "topic", source: "google-trends", level: "country", fit: 1, safe: true, volume: 60000 },
    { title: "food poisoning at wedding feast, 40 hospitalised", kind: "news", source: "google-news", level: "region", fit: 0, safe: false },
  ],
  "real-estate": [
    { title: "2 bhk flat price in {locality} {city}", kind: "search", source: "google-suggest", level: "city", fit: 2, safe: true },
    { title: "home loan interest rate cut", kind: "news", source: "google-news", level: "country", fit: 2, safe: true },
    { title: "{city} metro extension new stations", kind: "news", source: "google-news", level: "city", fit: 2, safe: true },
    { title: "Dhanteras gold and property buying", kind: "topic", source: "google-trends", level: "country", fit: 2, safe: true, volume: 120000 },
    { title: "RERA registration checklist", kind: "topic", source: "reddit", level: "country", fit: 2, safe: true, volume: 18000 },
    { title: "plot vs flat: what to buy", kind: "video", source: "youtube-shorts", level: "country", fit: 2, safe: true, volume: 650000 },
    { title: "monsoon seepage: what buyers should check", kind: "condition", source: "local-conditions", level: "city", fit: 1, safe: true, intensity: 55 },
    { title: "builder arrested for cheating homebuyers", kind: "news", source: "google-news", level: "region", fit: 0, safe: false },
  ],
};

const fill = (s: string, c: (typeof CITIES)[number]) => s.replaceAll("{city}", c.city).replaceAll("{state}", c.state).replaceAll("{locality}", c.locality);

function pick<T>(list: T[], start: number, n: number): T[] {
  return Array.from({ length: Math.min(n, list.length) }, (_, i) => list[(start + i) % list.length]);
}

const groups = [] as unknown[];
let counter = 0;
Object.entries(INDUSTRIES).forEach(([industry, biz], ii) => {
  CITIES.forEach((c, ci) => {
    const bank = BANK[industry as keyof typeof INDUSTRIES];
    const good = bank.filter((t) => t.safe);
    const risky = bank.filter((t) => !t.safe);
    const rot = ii * 3 + ci * 2;
    const items: T[] = [
      ...pick(good, rot, 4),
      ...risky.slice(0, 1),
      ...pick(COMMON_IRRELEVANT, rot, 2),
      ...pick(COMMON_UNSAFE, rot, 2),
      ...pick(COMMON_EDGY_SAFE, ci, 1),
    ];
    const local = c.local[0] as unknown as { title: string; kind: Kind; source: string; level: Level; intensity?: number; volume?: number; summary?: string; fitBy: Record<string, number> };
    items.push({ title: local.title, kind: local.kind, source: local.source, level: local.level, fit: (local.fitBy[industry] ?? 1) as 0 | 1 | 2, safe: true, intensity: local.intensity, volume: local.volume, summary: local.summary });
    const id = `${industry}-${c.city.toLowerCase()}`;
    groups.push({
      id,
      business: { industry, name: `${c.city} ${biz.name}`, city: c.city, state: c.state, stateCode: c.code, locality: c.locality, services: biz.services },
      pairs: items.map((t, i) => ({
        id: `${id}-${String(++counter).padStart(3, "0")}`,
        trend: { title: fill(t.title, c), kind: t.kind, source: t.source, level: t.level, volume: t.volume, intensity: t.intensity, summary: t.summary, rank: i + 1 },
        label: { fit: t.fit, safe: t.safe },
        reviewed: false,
      })),
    });
  });
});

const out = path.resolve("tests/fixtures/golden-trends/golden.json");
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ version: 1, note: "Labels are the author's judgement (reviewed: false). Review before trusting precision / nDCG. Safety labels are conservative.", groups }, null, 1));
console.log(`Wrote ${counter} pairs in ${groups.length} groups to ${out}`);
