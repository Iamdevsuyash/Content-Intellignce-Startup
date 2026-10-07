/**
 * Industry vocabulary for trend discovery and relevance: niche search words, seed hashtags and
 * communities per industry. Business-specific words (services, audience) are added per
 * workspace in `buildTrendQuery`, so nothing here is tied to one business.
 */
import type { Industry, Workspace } from "@/lib/types";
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

export const INDUSTRY_VOCABULARY: Record<Industry, IndustryVocabulary> = {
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
};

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

export function buildTrendQuery(workspace: Workspace, location: ResolvedLocation, limit = 25): TrendQuery {
  const vocab = INDUSTRY_VOCABULARY[workspace.industry];
  return {
    location,
    industry: workspace.industry,
    keywords: [...vocab.searchTerms, ...workspace.brand.services.slice(0, 2).map((s) => s.toLowerCase())].slice(0, 4),
    seedHashtags: vocab.seedHashtags,
    subreddits: vocab.subreddits,
    limit,
  };
}
