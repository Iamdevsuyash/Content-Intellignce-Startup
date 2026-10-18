/**
 * Industry vocabulary for trend discovery and relevance: niche search words, seed hashtags and
 * communities per industry. Business-specific words (services, audience) are added per
 * workspace in `buildTrendQuery`, so nothing here is tied to one business.
 */
import type { Industry, Workspace } from "@/lib/types";
import { slug } from "./geo";
import { CITY_ALIASES, NATIVE_CITY_NAMES } from "./pincode";
import type { ResolvedLocation, TrendQuery } from "./types";

interface IndustryVocabulary {
  /** Words that make a trend relevant to the industry (lowercase, singular stems are fine). */
  keywords: string[];
  /** 2–3 short phrases searched on YouTube / Google Suggest / LinkedIn. */
  searchTerms: string[];
  seedHashtags: string[];
  subreddits: string[];
  /** Everyday themes this industry can credibly connect to (weather, festivals, exams…). */
  bridges: string[];
}

const BY_INDUSTRY = {
  "healthcare-dental": {
    keywords: ["dental", "dentist", "teeth", "tooth", "smile", "braces", "aligner", "aligners", "gum", "gums", "cavity", "oral", "floss", "whitening", "teeth whitening", "implant", "implants", "veneers", "crown", "scaling", "root canal", "rct", "wisdom tooth", "sensitivity", "sweet", "sugar", "mouth", "breath"],
    searchTerms: ["dentist", "teeth whitening", "dental tips"],
    seedHashtags: ["dentist", "dentalcare", "smile", "oralhealth", "teeth"],
    subreddits: ["Dentistry", "Teeth"],
    bridges: ["festival sweets", "wedding season smile", "kids school", "cold drinks in heat", "chai and coffee stains"],
  },
  "healthcare-clinic": {
    keywords: ["health", "doctor", "clinic", "fever", "dengue", "diabetes", "bp", "heart", "checkup", "immunity", "flu", "virus", "pollution", "aqi", "heat", "hydration", "allergy", "cough", "vaccine", "sleep", "diet", "fitness"],
    searchTerms: ["health tips", "doctor advice", "fever"],
    seedHashtags: ["health", "healthylifestyle", "doctor", "wellness", "healthtips"],
    subreddits: ["AskDocs", "HealthyFood"],
    bridges: ["weather change", "air pollution", "heatwave", "monsoon infections", "festival eating", "exam stress"],
  },
  "healthcare-skin": {
    keywords: ["skin", "skincare", "acne", "pimple", "pigmentation", "tan", "sunscreen", "spf", "glow", "hair", "hairfall", "dandruff", "scalp", "dermatologist", "rash", "eczema", "humidity", "uv", "pollution", "aqi"],
    searchTerms: ["skin care tips", "hair fall", "dermatologist advice"],
    seedHashtags: ["skincare", "dermatologist", "haircare", "skincaretips", "healthyskin"],
    subreddits: ["SkincareAddiction", "IndianSkincareAddicts"],
    bridges: ["summer heat", "humidity", "monsoon", "air pollution", "festival prep", "wedding season"],
  },
  fitness: {
    keywords: ["fitness", "gym", "workout", "protein", "weight", "fat", "muscle", "yoga", "run", "marathon", "diet", "cardio", "strength", "health", "steps"],
    searchTerms: ["workout", "gym tips", "weight loss"],
    seedHashtags: ["fitness", "gym", "workout", "fitnessmotivation", "yoga"],
    subreddits: ["Fitness", "fitnessIndia"],
    bridges: ["festival calories", "cricket fitness", "wedding prep", "new year goals", "monsoon indoor workout"],
  },
  beauty: {
    keywords: ["skin", "skincare", "hair", "makeup", "salon", "glow", "facial", "bridal", "nail", "spa", "sunscreen", "acne", "beauty"],
    searchTerms: ["skincare routine", "bridal makeup", "hair care"],
    seedHashtags: ["skincare", "makeup", "beauty", "hairstyle", "bridalmakeup"],
    subreddits: ["IndianSkincareAddicts", "IndianMakeupAddicts"],
    bridges: ["festival look", "wedding season", "humidity hair", "sun and heat", "pollution skin"],
  },
  "real-estate": {
    keywords: ["property", "home", "flat", "apartment", "house", "rent", "plot", "real estate", "loan", "emi", "interest rate", "rera", "metro", "infrastructure"],
    searchTerms: ["property prices", "home loan", "new projects"],
    seedHashtags: ["realestate", "property", "dreamhome", "homesweethome", "realestateindia"],
    subreddits: ["IndiaInvestments", "indianrealestate"],
    bridges: ["new metro or road", "interest rate change", "festival home buying", "monsoon home care"],
  },
  education: {
    keywords: ["exam", "study", "student", "course", "coaching", "result", "board", "jee", "neet", "upsc", "career", "skill", "admission", "school", "college"],
    searchTerms: ["exam preparation", "study tips", "career guidance"],
    seedHashtags: ["education", "students", "studytips", "exam", "career"],
    subreddits: ["Indian_Academia", "JEENEETards"],
    bridges: ["exam dates", "results day", "admissions", "cricket and study balance", "festival holidays"],
  },
  restaurant: {
    keywords: ["food", "restaurant", "cafe", "dish", "recipe", "street food", "chai", "sweet", "biryani", "thali", "snack", "dessert", "menu", "foodie", "delivery"],
    searchTerms: ["street food", "best food", "recipe"],
    seedHashtags: ["foodie", "food", "streetfood", "foodlover", "instafood"],
    subreddits: ["IndianFood", "food"],
    bridges: ["match day snacks", "festival sweets", "rainy day chai", "summer drinks", "weekend plans"],
  },
  "personal-brand": {
    keywords: ["creator", "growth", "career", "productivity", "story", "advice", "mindset", "lesson", "tips"],
    searchTerms: ["career advice", "productivity tips"],
    seedHashtags: ["motivation", "personalbranding", "growth", "mindset", "creator"],
    subreddits: ["Entrepreneur", "productivity"],
    bridges: ["news of the day", "viral moments", "sports moments", "festivals"],
  },
  ecommerce: {
    keywords: ["sale", "deal", "offer", "shop", "order", "gift", "product", "delivery", "discount", "brand", "festive", "launch"],
    searchTerms: ["online shopping", "gift ideas", "festive sale"],
    seedHashtags: ["shopping", "sale", "giftideas", "shoponline", "smallbusiness"],
    subreddits: ["IndianBeautyDeals", "ecommerce"],
    bridges: ["festival gifting", "sale season", "wedding gifts", "match day merch"],
  },
  finance: {
    keywords: ["money", "tax", "invest", "sip", "mutual fund", "stock", "market", "loan", "emi", "insurance", "saving", "gold", "rbi", "interest", "budget", "itr", "sebi"],
    searchTerms: ["investment tips", "tax saving", "personal finance"],
    seedHashtags: ["personalfinance", "investing", "money", "stockmarket", "financialfreedom"],
    subreddits: ["IndiaInvestments", "personalfinanceindia"],
    bridges: ["gold rate", "festival spending", "rbi policy", "tax deadline", "salary day"],
  },
} satisfies Partial<Record<Industry, IndustryVocabulary>>;

/** General physicians share the general clinic vocabulary. */
export const INDUSTRY_VOCABULARY: Record<Industry, IndustryVocabulary> = { ...BY_INDUSTRY, "healthcare-physician": BY_INDUSTRY["healthcare-clinic"] };

/**
 * Everyday business names → industry, plus default services that sharpen the niche searches
 * ("dermatologist" → clinic + dermatology, acne treatment, hair fall treatment).
 */
const INDUSTRY_ALIASES: Record<string, { industry: Industry; services?: string[] }> = {
  dentist: { industry: "healthcare-dental" },
  dental: { industry: "healthcare-dental" },
  orthodontist: { industry: "healthcare-dental", services: ["braces", "aligners"] },
  dermatologist: { industry: "healthcare-clinic", services: ["dermatology", "acne treatment", "hair fall treatment", "skin care"] },
  dermatology: { industry: "healthcare-clinic", services: ["dermatology", "acne treatment", "hair fall treatment", "skin care"] },
  skin: { industry: "healthcare-clinic", services: ["dermatology", "acne treatment", "skin care"] },
  doctor: { industry: "healthcare-clinic" },
  clinic: { industry: "healthcare-clinic" },
  hospital: { industry: "healthcare-clinic" },
  physiotherapist: { industry: "healthcare-clinic", services: ["physiotherapy", "back pain treatment"] },
  pediatrician: { industry: "healthcare-clinic", services: ["child health", "vaccination"] },
  gym: { industry: "fitness" },
  yoga: { industry: "fitness", services: ["yoga classes"] },
  salon: { industry: "beauty" },
  spa: { industry: "beauty" },
  parlour: { industry: "beauty" },
  cafe: { industry: "restaurant" },
  bakery: { industry: "restaurant", services: ["cakes", "bakery"] },
  food: { industry: "restaurant" },
  coaching: { industry: "education" },
  school: { industry: "education" },
  tutor: { industry: "education" },
  shop: { industry: "ecommerce" },
  store: { industry: "ecommerce" },
  property: { industry: "real-estate" },
  builder: { industry: "real-estate" },
  ca: { industry: "finance" },
  insurance: { industry: "finance" },
  creator: { industry: "personal-brand" },
  influencer: { industry: "personal-brand" },
};

/** Accepts an industry id ("healthcare-clinic") or an everyday name ("dermatologist"). */
export function resolveIndustry(input: string): { industry: Industry; services: string[] } | null {
  const key = input.trim().toLowerCase();
  if (key in INDUSTRY_VOCABULARY) return { industry: key as Industry, services: [] };
  const alias = INDUSTRY_ALIASES[key] ?? INDUSTRY_ALIASES[key.replace(/s$/, "")];
  return alias ? { industry: alias.industry, services: alias.services ?? [] } : null;
}

export const INDUSTRY_NAMES = [...Object.keys(INDUSTRY_VOCABULARY), ...Object.keys(INDUSTRY_ALIASES)];

const STOP = new Set(["and", "the", "for", "with", "our", "your", "from", "care", "services", "service", "best", "near", "clinic"]);

/** Business vocabulary: industry keywords + words from the services and audience. */
export function businessKeywords(workspace: Workspace): string[] {
  const vocab = INDUSTRY_VOCABULARY[workspace.industry];
  const fromProfile = [...workspace.brand.services, workspace.brand.targetAudience, workspace.description]
    .join(" ")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w.length > 3 && !STOP.has(w));
  return [...new Set([...vocab.keywords, ...workspace.brand.services.map((s) => s.toLowerCase()), ...fromProfile])].slice(0, 60);
}

/** Service tags first (#dermatology, #acnetreatment), then the industry's big tags. */
export function seedHashtagsFor(workspace: Workspace): string[] {
  const fromServices = workspace.brand.services.slice(0, 2).map((s) => s.toLowerCase().replace(/[^a-z0-9]/g, "")).filter((t) => t.length >= 3);
  return [...new Set([...fromServices, ...INDUSTRY_VOCABULARY[workspace.industry].seedHashtags])].slice(0, 5);
}

export function buildTrendQuery(workspace: Workspace, location: ResolvedLocation, limit = 25): TrendQuery {
  const vocab = INDUSTRY_VOCABULARY[workspace.industry];
  return {
    location,
    industry: workspace.industry,
    // The business's own services first: a dermatologist should search "dermatology", not "fever".
    keywords: [...new Set([...workspace.brand.services.slice(0, 2).map((s) => s.toLowerCase()), ...vocab.searchTerms])].slice(0, 4),
    seedHashtags: seedHashtagsFor(workspace),
    subreddits: vocab.subreddits,
    languages: location.languages,
    placeAliases: placeAliases(location),
    limit,
  };
}

/** City, locality and their alternative spellings (including native script). De-duplicated, lowercase for Latin text. */
export function placeAliases(location: ResolvedLocation): string[] {
  const city = slug(location.city);
  const all = [location.locality, location.city, ...(CITY_ALIASES[city] ?? []), ...(NATIVE_CITY_NAMES[city] ?? [])].filter((x): x is string => Boolean(x));
  const seen = new Set<string>();
  return all.filter((a) => (seen.has(a.toLowerCase()) ? false : (seen.add(a.toLowerCase()), true)));
}
