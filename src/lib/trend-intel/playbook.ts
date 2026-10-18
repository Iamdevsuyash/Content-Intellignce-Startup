/**
 * Deterministic trend → post playbook, used when no LLM is configured (and as a safety net when
 * the model returns nothing usable). Each trend is classified into an opportunity type and
 * turned into an angle, hook and visual with industry-specific wording. Hooks stay within the
 * headline target (40 characters) so they can be typeset as-is.
 */
import type { Industry, Workspace } from "@/lib/types";
import { COPY_TARGETS } from "@/lib/pipeline/schemas";
import { clampWords, industryPhrase } from "@/lib/pipeline/text";
import { normaliseTitle } from "./text";
import type { RankedTrend, TrendPostFormat } from "./types";
import { INDUSTRY_VOCABULARY } from "./vocabulary";

export type Opportunity = "condition" | "festival" | "local-search" | "niche-format" | "meme" | "local-moment" | "hashtag";

/**
 * Meme layouts we can use without any licensing question: they describe a *structure* only. The
 * picture is always an original image generated or supplied by the business, never the meme's.
 */
export interface MemeLayout {
  id: string;
  name: string;
  structure: string;
  license: "structure-only";
}

export const MEME_LAYOUTS: MemeLayout[] = [
  { id: "expectation-reality", name: "Expectation vs reality", structure: "two panels: 'Expectation' on the left, 'Reality' on the right, one short line each", license: "structure-only" },
  { id: "myth-fact", name: "Myth vs fact", structure: "top half 'Myth' with a crossed-out claim, bottom half 'Fact' with the one-line truth", license: "structure-only" },
  { id: "pov-caption", name: "POV caption", structure: "one full-bleed original photo, 'POV:' caption on top, relatable punchline below", license: "structure-only" },
  { id: "this-or-that", name: "This or that", structure: "two stacked rows, the habit to drop (dimmed) and the habit to keep (highlighted)", license: "structure-only" },
  { id: "nobody-vs-me", name: "Nobody / Me", structure: "'Nobody:' line, 'Me:' punchline, one reaction-style original photo", license: "structure-only" },
];

/** Same title, same layout: stable across scans. */
export function memeLayoutFor(title: string): MemeLayout {
  let h = 0;
  for (const ch of normaliseTitle(title)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return MEME_LAYOUTS[h % MEME_LAYOUTS.length];
}

/** Hook, angle and visual per industry group for a festival or local event. `{n}` is the event name. */
const FESTIVAL_COPY: Record<Group, [string, string, string]> = {
  dental: ["Sweet {n}, healthy smile", "Enjoy {n} sweets without the toothache: timing, rinsing and brushing tips for the festive days.", "a festive plate of Indian sweets beside a toothbrush cup, diyas and marigolds, warm golden light"],
  clinic: ["{n}: celebrate, stay healthy", "Enjoy {n} with simple health habits for the family: food balance, hydration, sleep and when to call the doctor.", "a family sharing a festive meal at home, diyas and marigolds, warm golden light"],
  fitness: ["{n} feasts, fit you", "Enjoy the {n} food and keep your progress with a quick daily routine.", "a yoga mat with festive diyas and marigold garlands, warm golden light"],
  beauty: ["Your {n} glow plan", "A short prep plan for {n} skin, hair and makeup.", "a festive makeup look with marigolds and diyas, warm golden light"],
  food: ["{n} specials are here", "Our {n} menu and sweets for family gatherings.", "a festive table of Indian dishes and sweets with diyas, warm golden light"],
  general: ["Happy {n} from our family", "Festive wishes for {n} from the team, with how we are open this season.", "festive decorations and diyas in warm golden light"],
};

const SOLEMN_COPY: [string, string, string] = ["In remembrance: {n}", "A short, respectful message for {n}. No offers, no promotion.", "a single lit diya or fresh flowers on a plain surface, calm muted tones, soft light"];

export interface PlaybookIdea {
  opportunity: Opportunity;
  angle: string;
  hook: string;
  localConnection: string;
  format: TrendPostFormat;
  formatNotes?: string;
  visualIdea: string;
  fit: number;
}

type Group = "dental" | "clinic" | "fitness" | "beauty" | "food" | "general";
const GROUP: Record<Industry, Group> = {
  "healthcare-dental": "dental",
  "healthcare-clinic": "clinic",
  "healthcare-skin": "clinic",
  "healthcare-physician": "clinic",
  fitness: "fitness",
  beauty: "beauty",
  restaurant: "food",
  "real-estate": "general",
  education: "general",
  "personal-brand": "general",
  ecommerce: "general",
  finance: "general",
};

type ConditionKind = "aqi" | "heat" | "cold" | "rain" | "uv" | "humid" | "festive" | "winter" | "summer" | "monsoon";

function conditionKind(title: string): ConditionKind | null {
  const t = title.toLowerCase();
  if (t.includes("air quality") || t.includes("aqi")) return "aqi";
  if (t.includes("heatwave") || t.includes("hot days")) return "heat";
  if (t.includes("cold wave")) return "cold";
  if (t.includes("rain")) return "rain";
  if (t.includes("uv")) return "uv";
  if (t.includes("humid")) return "humid";
  if (t.includes("festive")) return "festive";
  if (t.includes("winter")) return "winter";
  if (t.includes("summer")) return "summer";
  if (t.includes("monsoon")) return "monsoon";
  return null;
}

/** [hook, angle, visual] per condition and industry group; `general` is the fallback. */
const CONDITION_COPY: Record<ConditionKind, Partial<Record<Group, [string, string, string]>>> = {
  aqi: {
    dental: ["Smoggy air? Your mouth notices too", "Polluted air dries the mouth and irritates gums; simple habits (water, nasal breathing, rinsing) protect your smile on high-AQI days.", "a tall glass of water and a toothbrush cup on a sunlit windowsill, hazy city skyline softly blurred outside, calm indoor light"],
    clinic: ["Poor air today: protect your lungs", "High AQI days hit children, elders and asthma patients first; practical steps to breathe safer and when to see a doctor.", "a tidy living room with closed windows, an air purifier and a folded face mask on the table, hazy city visible outside, soft daylight"],
    fitness: ["Bad air day? Train indoors", "When AQI is high, move workouts indoors and lower the intensity; a quick indoor routine members can follow.", "an empty yoga mat, dumbbells and a water bottle in a bright home corner, hazy city outside the window"],
    beauty: ["Pollution vs your skin", "Smog clogs pores and dulls skin; an after-commute cleansing routine for high-AQI days.", "gentle face cleanser, cotton pads and a towel on a clean bathroom counter, soft morning light"],
    general: ["Hazy skies today? Stay safe", "High AQI in the city today; how we are looking after customers and staff, and simple precautions.", "a hazy city street at morning with people wearing masks, soft diffused light"],
  },
  heat: {
    dental: ["Beat the heat, not your teeth", "Ice-cold drinks and sugary coolers spike sensitivity and cavities in summer; smarter ways to cool down.", "a glass of chilled lemon water with mint on a sunny windowsill, bright summer light"],
    clinic: ["Heatwave alert: stay hydrated", "Signs of heat exhaustion, who is at risk, and easy hydration habits for the heatwave.", "a clay water pot, glasses of water and ORS sachets on a shaded table on a bright hot day"],
    food: ["Too hot to cook? We've got you", "Cooling menu picks for the heatwave, ready when you are.", "a table of chilled summer drinks and light dishes in bright natural light"],
    general: ["Hot week ahead: we're ready", "How we're keeping customers comfortable during the heat.", "a cool shaded storefront on a bright sunny day"],
  },
  cold: {
    dental: ["Cold air making teeth ache?", "Cold weather sensitivity is common; what causes it and when it needs a check-up.", "a cup of warm water and a soft toothbrush beside a wool scarf on a wooden table, cosy winter light"],
    clinic: ["Cold wave: keep elders warm", "Cold waves raise BP and breathing problems; simple ways to protect elders and children.", "a warm shawl, a cup of haldi milk and a blood pressure monitor on a table by a foggy window, soft winter light"],
    general: ["Chilly days, warm welcome", "Cold-weather tips and what we offer this week.", "a cosy warm interior on a foggy winter morning"],
  },
  rain: {
    dental: ["Rainy days, chai & your teeth", "Rainy-day chai and pakoras are a tradition; how to enjoy them without stains or cavities.", "a cup of masala chai and pakoras by a rain-streaked window, warm light"],
    clinic: ["Rain is here: stop infections", "Monsoon brings dengue, malaria and stomach infections; prevention at home and warning signs.", "a clean home with mosquito net and boiled water on a rainy day, soft light"],
    food: ["Rain outside, chai inside", "Rainy-day comfort food is here; come in or order in.", "steaming chai and fritters on a table by a rainy window"],
    beauty: ["Rain-proof your hair and skin", "Humidity and rain frizz hair and cause breakouts; a monsoon care routine.", "a woman with healthy hair by a rainy window, soft light"],
    general: ["Rainy week? We're open", "Rain-week tips and how to reach us without getting soaked.", "a cosy shopfront glowing on a rainy street"],
  },
  uv: {
    beauty: ["High UV today: wear SPF", "The UV index is very high; how to choose and reapply sunscreen.", "a sunscreen bottle on a sunny windowsill with soft shadows"],
    clinic: ["Strong sun today: protect skin", "Very high UV raises sunburn and heat risk; easy precautions.", "an umbrella, sunglasses and sunscreen on a bench in bright sunshine"],
    general: ["Bright sun, take care", "Sun-safety tips for a very high UV day.", "a shaded street cafe on a bright day"],
  },
  humid: {
    beauty: ["Sticky weather? Skin reset", "Humid days need lighter skincare; a simple routine.", "light skincare products on a bathroom shelf, airy morning light"],
    general: ["Humid out there: stay fresh", "Small comforts for sticky days.", "a fresh airy interior with plants and soft daylight"],
  },
  festive: {
    dental: ["Festive sweets, happy teeth", "Enjoy festival mithai without the toothache: timing, rinsing and brushing tips for the festive weeks.", "a festive plate of Indian sweets with diyas and marigold flowers, warm golden light"],
    clinic: ["Feast smart this festive season", "Festive eating, late nights and pollution add up; simple ways for diabetic and heart patients to enjoy the season safely.", "a festive Indian thali with diyas and marigolds, warm golden light"],
    fitness: ["Festive feasts, fit you", "Enjoy the festival food and keep progress with a quick daily routine.", "a yoga mat with festive diyas and marigold garlands around it, warm golden light"],
    beauty: ["Your festive glow plan", "A two-week prep plan for festive skin and hair.", "a festive makeup look with marigolds and diyas, warm golden light"],
    food: ["Festive specials are here", "Our festive menu and sweets for family gatherings.", "a festive table of Indian sweets and diyas, warm golden light"],
    general: ["Festive season is here", "Festive offers and greetings from the team.", "festive diyas and marigold decorations in warm golden light"],
  },
  winter: {
    dental: ["Wedding season smile check", "Weddings are coming; a cleaning or polish two weeks before keeps photos bright.", "a bright, happy smile with festive wedding decor in soft focus"],
    general: ["Winter and wedding season", "What we offer for the wedding and winter season.", "warm winter wedding decor with fairy lights"],
  },
  summer: {
    general: ["Summer is here: be ready", "Summer tips from our team.", "a bright summer day with cool drinks in the shade"],
  },
  monsoon: {
    clinic: ["Monsoon health checklist", "Dengue, malaria and stomach infections rise in the monsoon; prevention at home.", "a clean home with mosquito net on a rainy day"],
    general: ["Monsoon is here", "Monsoon tips from our team.", "a cosy interior on a rainy day"],
  },
};

const STRIP_RE = /#[\p{L}\p{M}\p{N}_]+|@\S+|[\p{Extended_Pictographic}️]|\s*[|•–—]\s*.*$/gu;

/** A readable subject from a scraped title: no hashtags, mentions, emoji or "| channel" tails. */
export function cleanSubject(title: string): string {
  const cleaned = title.replace(STRIP_RE, " ").replace(/\s+/g, " ").trim();
  return cleaned || title.replace(/^#/, "");
}

/** Hook variants for a niche short-video trend, best first, per industry group. */
const VIDEO_HOOKS: Record<Group, (kw: string, city: string) => string[]> = {
  dental: (kw) => [`${kw}: myth or fact?`],
  clinic: (kw) => [`${kw}: myth or fact?`],
  food: (kw, city) => [`${kw} in ${city}: must-try`, `${kw}: must-try`],
  beauty: (kw) => [`${kw}: what actually works`, `${kw}, done right`],
  fitness: (kw) => [`${kw}: what actually works`, `${kw}, done right`],
  general: (kw, city) => [`${kw}: what ${city} should know`, `${kw}: what to know`],
};

/** Searches for these are people looking for a provider ("dentist varanasi lanka"). */
const PROVIDERS = new Set(["dentist", "orthodontist", "doctor", "clinic", "physio", "dermatologist", "gym", "trainer", "salon", "parlour", "restaurant", "cafe", "tutor", "coaching", "broker", "agent", "ca"]);
/** Search words that are not a place ("veg", "price", "timings", "reddit"). */
const MODIFIERS = new Set(["veg", "nonveg", "price", "prices", "cost", "open", "timing", "timings", "number", "contact", "review", "reviews", "reddit", "list", "online", "home", "24", "hours"]);

/** Words that name the industry itself; a more specific keyword is a better post subject. */
const GENERIC = new Set(["dental", "dentist", "teeth", "tooth", "doctor", "clinic", "health", "food", "restaurant", "fitness", "gym", "beauty", "salon", "property", "money", "student", "smile", "mouth", "oral"]);

/** Business keywords present in the trend: specific before generic, title before hashtags, longest first. */
function matchedKeywords(t: RankedTrend, keywords: string[]): string[] {
  const title = ` ${normaliseTitle(cleanSubject(t.title))} `;
  const hay = ` ${normaliseTitle([t.title, t.summary ?? "", t.hashtags.join(" ")].join(" "))} `;
  const rank = (k: string) => (GENERIC.has(k) ? 2 : 0) + (title.includes(` ${normaliseTitle(k)}`) ? 0 : 1);
  return keywords
    .filter((k) => k.length > 2 && hay.includes(` ${normaliseTitle(k)}`))
    .sort((a, b) => rank(a) - rank(b) || b.length - a.length);
}

const fit = (hook: string) => clampWords(hook, COPY_TARGETS.headline);
/** First variant that fits the headline target untouched; otherwise the last one, clamped. */
const fitFirst = (...hooks: string[]) => hooks.find((h) => h.length <= COPY_TARGETS.headline) ?? fit(hooks[hooks.length - 1]);
/** Capitalise; short acronyms (RCT, BP, SIP) in full caps. */
const cap = (s: string) => (s.length <= 3 ? s.toUpperCase() : s.charAt(0).toUpperCase() + s.slice(1));

export function classify(t: RankedTrend, keywords: string[], humour: boolean): Opportunity | null {
  if (!t.safety.safe) return null;
  if (t.kind === "event") return "festival";
  if (t.kind === "condition") return "condition";
  const relevant = matchedKeywords(t, keywords).length > 0;
  if (t.kind === "meme") return humour ? "meme" : null;
  if (t.sources.includes("google-suggest") && relevant) return "local-search";
  if ((t.kind === "video" || t.kind === "topic" || t.kind === "search") && relevant) return "niche-format";
  if (t.kind === "hashtag" && relevant) return "hashtag";
  if (t.locality.level === "city" && t.kind === "news" && t.relevance >= 30) return "local-moment";
  return null;
}

export function ideaFor(t: RankedTrend, workspace: Workspace, city: string, keywords: string[]): PlaybookIdea | null {
  const humour = ["witty", "friendly"].includes(workspace.brand.tone);
  const opportunity = classify(t, keywords, humour);
  if (!opportunity) return null;
  // Skin and hair clinics talk about weather and pollution the way beauty businesses do.
  const skinClinic = workspace.industry === "healthcare-clinic" && /derma|skin|acne|hair/i.test(workspace.brand.services.join(" "));
  const group = skinClinic ? "beauty" : GROUP[workspace.industry];
  const industry = industryPhrase(workspace.industry);
  const subject = cleanSubject(t.title);
  // Hook subjects come from the industry vocabulary and services only; profile prose words
  // ("family", "modern") make relevance but not headlines.
  const core = [...INDUSTRY_VOCABULARY[workspace.industry].keywords, ...workspace.brand.services.map((s) => s.toLowerCase())];
  const kw = matchedKeywords(t, core)[0] ?? INDUSTRY_VOCABULARY[workspace.industry].searchTerms[0];
  const local = t.locality.level === "city" ? `It is happening in ${city} right now.` : `Trending in ${t.locality.name}; the post gives it a ${city} angle.`;

  switch (opportunity) {
    case "condition": {
      const kind = conditionKind(t.title);
      const copy = kind ? (CONDITION_COPY[kind][group] ?? CONDITION_COPY[kind].general) : undefined;
      if (!copy) return null;
      return {
        opportunity,
        hook: fit(copy[0]),
        angle: copy[1],
        localConnection: `Everyone in ${city} is living through it this week: ${t.title.toLowerCase()}.`,
        format: "image",
        formatNotes: "Timely tip post: one clear headline, one practical line, CTA.",
        visualIdea: `${copy[2]}, ${city} setting`,
        fit: 88,
      };
    }
    case "festival": {
      const solemn = t.sensitivity === "solemn";
      const copy = solemn ? SOLEMN_COPY : FESTIVAL_COPY[group];
      const name = subject;
      const place = t.locality.level === "city" ? city : t.locality.level === "region" ? t.locality.name : "India";
      return {
        opportunity,
        hook: fit(copy[0].replace("{n}", name)),
        angle: copy[1].replace(/\{n\}/g, name),
        localConnection: `${name} is part of life in ${place}; ${t.summary ? t.summary.replace(/\.$/, "") : "it is coming up"}.`,
        format: "image",
        formatNotes: solemn ? "Respectful message only: one clear line, no offer, no hard CTA." : "Greeting-style post: warm headline, one helpful line, soft CTA.",
        visualIdea: `${copy[2]}, ${city} feel`,
        fit: solemn ? 70 : t.locality.level === "country" ? 80 : 90,
      };
    }
    case "local-search": {
      const q = cap(subject.replace(/\?+$/, ""));
      const question = /^(how|what|which|why|when|is|are|can|does|do|should|will)\b/i.test(q);
      // "dentist varanasi lanka" / "dentist near me": someone looking for a provider, maybe in an area.
      const area = q
        .toLowerCase()
        .replace(new RegExp(`\\b(${[kw, city.toLowerCase(), "near me", "best", "top", "cheap", "good"].map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "g"), " ")
        .replace(/\s+/g, " ")
        .trim();
      const place = area && area.split(" ").length === 1 && !MODIFIERS.has(area) ? cap(area) : city;
      const cityRe = new RegExp(`\\s*\\b${city.toLowerCase()}\\b\\s*`, "i");
      // "fever doctor in patna" → "fever doctor" (no dangling "in" before the city is re-added).
      const withoutCity = q
        .replace(cityRe, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\s+(in|at|near|of|for)$/i, "");
      return {
        opportunity,
        hook: /\b(cost|price|fees?|charges?)\b/i.test(q)
          ? fitFirst(`${cap(kw)} cost in ${city}? Read this`, `${cap(kw)} cost in ${city}?`, `${cap(kw)} cost, explained`)
          : question
            ? fitFirst(`${q}?`, `${cap(kw)}: your questions answered`, `${cap(kw)}, answered`)
            : PROVIDERS.has(kw)
              ? fitFirst(`Looking for a ${kw} in ${place}?`, `${cap(kw)} in ${place}?`, `${cap(kw)} near you`)
              : cityRe.test(q)
                ? fitFirst(`${cap(withoutCity)} in ${city}?`, `${cap(kw)} in ${city}?`)
                : fitFirst(`${q}?`, `${cap(kw)}?`),
        angle: `Answer what people in ${city} are googling — "${subject}" — honestly, with what affects the answer and when to visit ${workspace.name}.`,
        localConnection: `A real Google search from ${city}; answering it builds trust with people already looking.`,
        format: "carousel",
        formatNotes: "FAQ carousel: the question as the cover, 3–4 short answer slides, CTA slide.",
        visualIdea: `a friendly ${industry} professional explaining something to a local client in a bright, modern ${industry} setting in ${city}`,
        fit: 84,
      };
    }
    case "niche-format": {
      const video = t.kind === "video";
      const generic = GENERIC.has(kw);
      // Short brand for hooks; a name that starts with the city ("Patna Family Clinic") stays whole.
      const words = workspace.name.split(" ");
      const brand = words[0].toLowerCase() === city.toLowerCase() || words[0].length < 4 ? workspace.name : words[0];
      return {
        opportunity,
        hook: generic
          ? fit(video ? `A real day at ${brand}` : `Ask ${brand}: ${city}'s questions`)
          : video
            ? fitFirst(...VIDEO_HOOKS[group](cap(kw), city))
            : fitFirst(`${cap(kw)}: what ${city} should know`, `${cap(kw)}: what to know`),
        angle: video
          ? `"${subject}" style Shorts are getting views; make ${workspace.name}'s own version about ${kw} with a ${city} twist.`
          : `"${subject}" is being discussed; share ${workspace.name}'s expert, practical take on ${kw}.`,
        localConnection: local,
        format: video ? "reel" : "image",
        formatNotes: video ? `Short video beat: hook question (2 s) → one myth or fact (8 s) → local CTA. Original: ${t.format ?? "short video"}.` : undefined,
        visualIdea: `a real-looking ${industry} scene about ${kw} in ${city}, one clear subject, natural light`,
        fit: 76,
      };
    }
    case "meme": {
      return {
        opportunity,
        hook: fit(`When the ${INDUSTRY_VOCABULARY[workspace.industry].searchTerms[0]} asks…`),
        angle: `Use the trending "${subject}" meme format for a light, relatable ${industry} joke that ends with a useful tip.`,
        localConnection: `Memes are what people in ${city} are sharing this week; a kind joke gets shared.`,
        format: "meme",
        formatNotes: `${memeLayoutFor(t.title).name}: ${memeLayoutFor(t.title).structure}. Original image only; keep it kind and never about a real patient or customer.`,
        visualIdea: `an expressive, funny but friendly moment in a ${industry} setting, staged like a meme reaction shot, bright colours`,
        fit: 62,
      };
    }
    case "hashtag": {
      return {
        opportunity,
        hook: fit(`${cap(kw)} tips, the ${city} way`),
        angle: `#${t.hashtags[0] ?? subject} is busy on ${t.sources.join(" and ")}; a helpful ${kw} post with the tag reaches people browsing it.`,
        localConnection: local,
        format: "image",
        visualIdea: `a clean, bright ${industry} close-up about ${kw}, ${city} lifestyle feel`,
        fit: 58,
      };
    }
    case "local-moment": {
      return {
        opportunity,
        hook: fit(`${city} today: ${subject}`),
        angle: `Join the local conversation about "${subject}" with ${workspace.name}'s helpful perspective.`,
        localConnection: `Local news people in ${city} are reading this week.`,
        format: "image",
        visualIdea: `a recognisable everyday street scene in ${city}, warm natural light`,
        fit: 55,
      };
    }
  }
}

/** Best ideas, at most two per opportunity type so one source cannot fill the list. */
export function playbookIdeas(trends: RankedTrend[], workspace: Workspace, city: string, keywords: string[], max: number) {
  const perType = new Map<Opportunity, number>();
  const ideas: { trend: RankedTrend; idea: PlaybookIdea }[] = [];
  const scored = trends
    .map((t) => ({ trend: t, idea: ideaFor(t, workspace, city, keywords) }))
    .filter((x): x is { trend: RankedTrend; idea: PlaybookIdea } => Boolean(x.idea))
    .sort((a, b) => b.idea.fit + b.trend.score * 0.3 + b.trend.relevance * 0.2 - (a.idea.fit + a.trend.score * 0.3 + a.trend.relevance * 0.2));
  const hooks = new Set<string>();
  for (const x of scored) {
    const n = perType.get(x.idea.opportunity) ?? 0;
    if (n >= 2 || hooks.has(x.idea.hook.toLowerCase())) continue;
    hooks.add(x.idea.hook.toLowerCase());
    perType.set(x.idea.opportunity, n + 1);
    ideas.push(x);
    if (ideas.length >= max) break;
  }
  return ideas;
}
