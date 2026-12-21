/**
 * Core domain types for Sitare — Content Intelligence.
 * These are provider-agnostic and shared by the data layer, AI services and UI.
 */

export type Platform = "instagram" | "facebook" | "youtube" | "linkedin";
export const PLATFORMS: Platform[] = ["instagram", "facebook", "youtube", "linkedin"];

export type ContentFormat = "reel" | "carousel" | "image" | "story" | "video" | "text";
export const CONTENT_FORMATS: ContentFormat[] = ["reel", "carousel", "image", "story", "video", "text"];

export type ContentCategory =
  | "educational"
  | "promotional"
  | "behind-the-scenes"
  | "testimonial"
  | "myth-busting"
  | "before-after"
  | "faq"
  | "trend"
  | "community";

export const CONTENT_CATEGORIES: ContentCategory[] = [
  "educational",
  "promotional",
  "behind-the-scenes",
  "testimonial",
  "myth-busting",
  "before-after",
  "faq",
  "trend",
  "community",
];

export type Industry =
  | "healthcare-dental"
  | "healthcare-clinic"
  | "healthcare-skin"
  | "healthcare-physician"
  | "healthcare-physio"
  | "healthcare-homeopathy"
  | "healthcare-ayurveda"
  | "fitness"
  | "beauty"
  | "real-estate"
  | "education"
  | "restaurant"
  | "personal-brand"
  | "ecommerce"
  | "finance";

export const INDUSTRIES: { value: Industry; label: string }[] = [
  { value: "healthcare-dental", label: "Healthcare / Dental" },
  { value: "healthcare-clinic", label: "Healthcare / Clinic" },
  { value: "healthcare-skin", label: "Healthcare / Skin & Hair" },
  { value: "healthcare-physician", label: "Healthcare / General Physician" },
  { value: "healthcare-physio", label: "Healthcare / Physiotherapy" },
  { value: "healthcare-homeopathy", label: "Healthcare / Homeopathy" },
  { value: "healthcare-ayurveda", label: "Healthcare / Ayurveda" },
  { value: "fitness", label: "Fitness & Wellness" },
  { value: "beauty", label: "Beauty & Skincare" },
  { value: "real-estate", label: "Real Estate" },
  { value: "education", label: "Education & Coaching" },
  { value: "restaurant", label: "Food & Restaurant" },
  { value: "personal-brand", label: "Personal Brand / Creator" },
  { value: "ecommerce", label: "E-commerce / D2C" },
  { value: "finance", label: "Finance & Advisory" },
];

/**
 * Languages posts can be written in. The code is what logic keys on (script, fonts, voice, checks);
 * `promptName` is how the language is named to an LLM. Hinglish (Hindi in Roman script) is accepted
 * as input everywhere but is not an output language yet.
 */
export const CONTENT_LANGUAGES = [
  { code: "en", label: "English", nativeLabel: "English", promptName: "English", script: "latin" },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी", promptName: "Hindi (Devanagari script)", script: "devanagari" },
] as const;
export type ContentLanguage = (typeof CONTENT_LANGUAGES)[number]["code"];
export const CONTENT_LANGUAGE_CODES: ContentLanguage[] = CONTENT_LANGUAGES.map((l) => l.code);

/** Interface languages (per user, cookie). */
export type UiLanguage = ContentLanguage;

export type Tone = "professional" | "friendly" | "educational" | "witty" | "inspiring" | "urgent";
export const TONES: Tone[] = ["professional", "friendly", "educational", "witty", "inspiring", "urgent"];

/** Fonts the composer can render. Each must be available as TTF/OTF/WOFF (Satori does not read WOFF2). */
export const BRAND_FONTS = [
  "Inter",
  "Poppins",
  "Montserrat",
  "Roboto",
  "Open Sans",
  "Lato",
  "Oswald",
  "Playfair Display",
  "Merriweather",
  "Lora",
  "Noto Sans",
] as const;
export type BrandFont = (typeof BRAND_FONTS)[number];

/**
 * Brand identity and business context used by content generation. Stored as columns on Workspace
 * for now; may move to its own table once brands need versioning or multiple kits.
 */
export interface BrandProfile {
  services: string[];
  targetAudience: string;
  usp: string;
  goals: string[];
  tone: Tone;
  /** Voiceover voice for videos (a name from `SPEECH_VOICES`); empty = choose by tone. */
  voice: string;
  /** Whether videos get a licensed background music bed (when a music provider is configured). */
  musicEnabled: boolean;
  language: string;
  /** Hex colours, primary first. */
  colors: string[];
  headingFont: BrandFont;
  bodyFont: BrandFont;
  /** Free-text dos and don'ts (claims to avoid, words to use, visual style). */
  guidelines: string;
  logoAssetId: string | null;
}

export const DEFAULT_BRAND: BrandProfile = {
  services: [],
  targetAudience: "",
  usp: "",
  goals: [],
  tone: "friendly",
  voice: "",
  musicEnabled: true,
  language: "English",
  colors: [],
  headingFont: "Poppins",
  bodyFont: "Inter",
  guidelines: "",
  logoAssetId: null,
};

/* ---------------------------------------------------------------------------------------------- */
/* Business details (contact, hours, team, rules)                                                  */
/* ---------------------------------------------------------------------------------------------- */

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** One opening window; `days` share the same hours. Times are 24-hour "HH:MM". */
export interface OpeningHours {
  days: Weekday[];
  open: string;
  close: string;
}

/** A doctor or other practitioner whose name may appear on posts. */
export interface TeamMember {
  id: string;
  name: string;
  /** e.g. "Dermatologist". */
  role: string;
  /** e.g. "MD (Dermatology), MBBS". */
  qualification: string;
  /** State/National Medical Register number, shown on clinic posts (NMC guidelines 2026, cl. 3.2). */
  registrationNo: string;
  /** Whether this person's identity footer goes on posts. */
  showOnPosts: boolean;
}

/** Which rule set the compliance check applies. `nmc-india`: registered medical practitioners in India. `ayush-india`: homeopathy and Ayurveda clinics. */
export type ComplianceRuleset = "none" | "nmc-india" | "ayush-india";

export interface ComplianceSettings {
  ruleset: ComplianceRuleset;
  /** Mark posts as AI-generated (a visible label). On by default for `nmc-india` (cl. 7.2). */
  aiMark: boolean;
  /** Show the practitioner's name, qualification and registration number on posts (cl. 3.2). */
  doctorFooter: boolean;
}

export interface BusinessDetails {
  /** Sub-specialties or business kinds, free text chosen from the vertical's suggestions. */
  specialties: string[];
  /** `reviewUrl`: the business's "write a review" link on Google, used by review requests in Customer Follow-ups. */
  contact: { phone: string; whatsapp: string; email: string; website: string; mapsUrl: string; reviewUrl: string };
  address: { line: string; locality: string; city: string; state: string; pincode: string };
  hours: OpeningHours[];
  /** Languages the owner's customers speak; the first is the suggested content language. */
  customerLanguages: ContentLanguage[];
  team: TeamMember[];
  compliance: ComplianceSettings;
  onboarding: { step: number; completedAt: string | null };
}

export const DEFAULT_DETAILS: BusinessDetails = {
  specialties: [],
  contact: { phone: "", whatsapp: "", email: "", website: "", mapsUrl: "", reviewUrl: "" },
  address: { line: "", locality: "", city: "", state: "", pincode: "" },
  hours: [],
  customerLanguages: [],
  team: [],
  compliance: { ruleset: "none", aiMark: false, doctorFooter: false },
  // Rows from before onboarding existed have no record; they count as complete (see `isOnboarded`).
  onboarding: { step: 0, completedAt: null },
};

export interface Workspace {
  id: string;
  name: string;
  industry: Industry;
  location: string;
  description: string;
  handle: string;
  followers: number;
  platforms: Platform[];
  timezone: string;
  /** Subscription plan id (see `@/lib/plans`); missing or unknown values behave as "starter". */
  plan?: string;
  brand: BrandProfile;
  details: BusinessDetails;
}

/** Fields accepted when creating a workspace; brand and details fall back to their defaults, plan to "starter". */
export type WorkspaceInput = Omit<Workspace, "id" | "brand" | "details" | "plan"> & { plan?: string; brand?: Partial<BrandProfile>; details?: Partial<BusinessDetails> };
export type WorkspaceUpdate = Partial<Omit<Workspace, "id" | "brand" | "details">> & { brand?: Partial<BrandProfile>; details?: Partial<BusinessDetails> };

/* ---------------------------------------------------------------------------------------------- */
/* Assets                                                                                          */
/* ---------------------------------------------------------------------------------------------- */

export type AssetType = "logo" | "photo" | "product" | "team" | "video" | "marketing" | "generated";
export const ASSET_TYPES: AssetType[] = ["logo", "photo", "product", "team", "video", "marketing", "generated"];
export type AssetSource = "upload" | "generated" | "stock";

export interface Asset {
  id: string;
  workspaceId: string;
  type: AssetType;
  source: AssetSource;
  /** Key in the storage backend, not a public URL. */
  storagePath: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  bytes: number;
  /** Length of a video asset, seconds; null for images. */
  durationSec: number | null;
  /** Storage key of a still frame (JPEG) of a video asset, for thumbnails and review; null for images. */
  posterPath: string | null;
  description: string;
  tags: string[];
  /** Required credit line for stock assets (e.g. "Photo by X on Pexels"). */
  attribution: string | null;
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export type AssetInput = Omit<Asset, "id" | "workspaceId" | "usageCount" | "lastUsedAt" | "createdAt" | "durationSec" | "posterPath"> &
  Partial<Pick<Asset, "durationSec" | "posterPath">>;
export type AssetUpdate = Partial<Pick<Asset, "type" | "description" | "tags">>;

/* ---------------------------------------------------------------------------------------------- */
/* Content generation                                                                              */
/* ---------------------------------------------------------------------------------------------- */

/** `image_post`: one branded 4:5 image. `video`: a 15–30 s vertical 9:16 video (Reels, Shorts, TikTok). */
export const GENERATION_FORMATS = ["image_post", "video"] as const;
export type GenerationFormat = (typeof GENERATION_FORMATS)[number];

/** Pipeline stages in execution order. Regeneration restarts from any stage. */
export const GENERATION_STAGES = [
  "script",
  "storyboard",
  "asset_selection",
  "image_generation",
  "composition",
  "quality_check",
] as const;
export type GenerationStage = (typeof GENERATION_STAGES)[number];

export type GenerationStatus = "queued" | "running" | "completed" | "failed";
export type StageStatus = "pending" | "running" | "completed" | "failed" | "skipped";

export interface StageRecord {
  status: StageStatus;
  /** Stage-specific output, validated by the stage that produced it. */
  output?: unknown;
  provider?: string;
  model?: string;
  costUsd: number;
  latencyMs: number;
  attempts: number;
  error?: string;
  startedAt?: string;
  completedAt?: string;
  /** Set while a run is paused before this stage: what the next run needs to carry on (see `GENERATION_HANDOFF`). */
  handoff?: { feedback?: string; qcRounds: number };
}

export interface GenerationInput {
  topic: string;
  platform: Platform;
  tone?: Tone;
  /** Extra direction from the user (offer, event, date). */
  notes?: string;
  /** Language for this post when it differs from the business's content language. */
  language?: ContentLanguage;
  /** Assets the user wants used; the asset-selection stage may add more. */
  assetIds?: string[];
  /** Assets not to use (set when the business asks for a different photo on regeneration). */
  excludeAssetIds?: string[];
  /** The trend the post was started from (Content Ideas). A snapshot, so later versions keep it. */
  trend?: TrendBrief;
  /** Videos only: animate the opening scene with an AI clip (costs about $0.50; needs `VIDEO_CLIP_PROVIDER`). */
  heroClip?: boolean;
}

/** What the generation stages need to know about a trend; built on the server from the workspace's own Trend row. */
export interface TrendBrief {
  id: string;
  name: string;
  /** Why the business can post about it now (the matcher's angle). */
  angle: string;
  hashtags: string[];
  /** A solemn occasion: a respectful message only, never promotion. */
  solemn: boolean;
  /** What kind of trend it is; steers the layout and imagery. Absent on snapshots saved before this existed. */
  kind?: TrendType;
}

export interface ContentGeneration {
  id: string;
  workspaceId: string;
  createdById: string | null;
  /** Previous version this one was regenerated from. */
  parentId: string | null;
  version: number;
  format: GenerationFormat;
  input: GenerationInput;
  status: GenerationStatus;
  currentStage: GenerationStage | null;
  stages: Partial<Record<GenerationStage, StageRecord>>;
  outputAssetId: string | null;
  error: string | null;
  costUsd: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export type GenerationCreate = Pick<ContentGeneration, "format" | "input"> &
  Partial<Pick<ContentGeneration, "createdById" | "parentId" | "version" | "stages">>;
export type GenerationUpdate = Partial<
  Pick<ContentGeneration, "status" | "currentStage" | "stages" | "outputAssetId" | "error" | "costUsd" | "completedAt">
>;

export interface Post {
  id: string;
  workspaceId: string;
  title: string;
  caption: string;
  platform: Platform;
  format: ContentFormat;
  category: ContentCategory;
  thumbnailColor: string;
  thumbnailEmoji: string;
  hashtags: string[];
  publishedAt: string; // ISO
  hour: number; // 0-23 local posting hour
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  views?: number;
  engagementRate: number; // 0-100
  performanceScore: number; // 0-100
  hookStrength: number; // 0-100
  /** Set for posts Sitare published: the generation that made them. */
  generationId?: string | null;
  /** The publishing provider's id for the post; the key insights are synced by. */
  externalId?: string | null;
  metricsUpdatedAt?: string | null;
}

/* ---------------------------------------------------------------------------------------------- */
/* Publishing                                                                                      */
/* ---------------------------------------------------------------------------------------------- */

export type PublicationStatus = "queued" | "running" | "scheduled" | "published" | "failed";

/** One attempt to publish a finished post or video to a platform. */
export interface Publication {
  id: string;
  workspaceId: string;
  generationId: string;
  /** The finished post or video (a `generated` Asset). */
  assetId: string;
  platform: Platform;
  /** Publishing provider that carried it out (`ayrshare`, `mock`). */
  provider: string;
  status: PublicationStatus;
  caption: string;
  hashtags: string[];
  scheduledFor: string | null;
  /** The provider's id for the post, used to read its insights. */
  externalId: string | null;
  permalink: string | null;
  attempts: number;
  error: string | null;
  /** What Sitare predicted for it when it was published; kept to learn from the outcome. */
  predictedScore: number | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PublicationCreate = Pick<Publication, "generationId" | "assetId" | "platform" | "provider" | "caption" | "hashtags"> & Partial<Pick<Publication, "scheduledFor" | "predictedScore">>;
export type PublicationUpdate = Partial<Pick<Publication, "status" | "externalId" | "permalink" | "attempts" | "error" | "publishedAt" | "scheduledFor">>;

/** A workspace's link to a publishing provider, as the browser may see it: never the secret. */
export interface SocialConnection {
  id: string;
  workspaceId: string;
  provider: string;
  label: string;
  status: "active" | "error";
  createdAt: string;
}

/** Server-side only: the connection with its encrypted secret. */
export interface SocialConnectionRecord extends SocialConnection {
  secretEnc: string;
}

/**
 * A workspace's own AI provider key, as the browser may see it: that one is set and its last four
 * characters, never the key. Owners set and clear these in Settings.
 */
export interface WorkspaceAiSecret {
  workspaceId: string;
  provider: "anthropic" | "openai" | "gemini";
  last4: string;
  updatedAt: string;
}

/** Server-side only: the secret with its encrypted key. */
export interface WorkspaceAiSecretRecord extends WorkspaceAiSecret {
  secretEnc: string;
}

export interface DailyMetric {
  date: string; // YYYY-MM-DD
  reach: number;
  impressions: number;
  engagement: number;
  followers: number;
  followerDelta: number;
  posts: number;
  profileVisits: number;
}

export type TrendType = "topic" | "hashtag" | "format" | "industry" | "seasonal";
export type TrendLabel = "Rising" | "Growing" | "Exploding" | "Early Opportunity";

/** A trend's wording in Hinglish: everyday Hindi in Roman letters, as local customers type it. */
export type TrendHinglish = { name: string; description: string; contentIdeas: string[] };

export interface Trend {
  id: string;
  name: string;
  type: TrendType;
  description: string;
  trendScore: number; // 0-100
  growthRate: number; // % week-over-week
  competition: number; // 0-100 (higher = more saturated)
  industryRelevance: number; // 0-100
  opportunityScore: number; // 0-100
  label: TrendLabel;
  volume: number; // weekly mentions / posts
  history: number[]; // 12 weeks of interest index
  platforms: Platform[];
  peakWindow?: string;
  contentIdeas: string[];
  /** The name, description and ideas in Hinglish (flag `hinglishIdeas`); ideas pair with `contentIdeas` by position. */
  hinglish?: TrendHinglish;
  relatedHashtags: string[];
  /** "seed" for the demo/seeded dataset, "live" for trends matched from fetched signals. */
  origin?: TrendOrigin;
  /** The TrendSignal a live trend was matched from. */
  signalId?: string;
  /** ISO timestamp after which a live trend is hidden. */
  expiresAt?: string;
}

export type TrendOrigin = "seed" | "live";

/* ---------------------------------------------------------------------------------------------- */
/* Trend signals — raw trending keywords collected by the background fetcher (src/lib/trends)      */
/* ---------------------------------------------------------------------------------------------- */

export type TrendSignalSource = "google_trends" | "gdelt" | "calendar" | "festivals" | "weather" | "google_news" | "autocomplete" | "reddit" | "youtube";
/**
 * "demand" = what people search for locally (autocomplete); like "news" it is scoped to one industry.
 * "local" = conditions in the business's city right now (heat, rain, air quality).
 */
export type TrendSignalKind = "topic" | "news" | "seasonal" | "demand" | "local";

export interface TrendNewsItem {
  title: string;
  url: string;
  source?: string;
}

/** One signal as returned by a source, before it is stored. */
export interface TrendSignalInput {
  source: TrendSignalSource;
  /** Normalised key; unique per (source, key, region). */
  key: string;
  title: string;
  kind: TrendSignalKind;
  /** "IN" for a country, "IN-KA" for a state, "IN-KA:bengaluru" for a city. */
  region: string;
  language: string;
  /** Approximate search traffic (Google Trends buckets); for "local" signals, how strong the condition is (0-100); 0 when unknown. */
  traffic: number;
  newsItems: TrendNewsItem[];
  imageUrl?: string | null;
  /** Calendar events: the day it happens (ISO date). */
  eventDate?: string | null;
  /** The query or industry that surfaced this signal (GDELT), if any. */
  topic?: string | null;
}

export interface TrendSignal extends TrendSignalInput {
  id: string;
  firstSeenAt: string;
  lastSeenAt: string;
  seenCount: number;
  /** Traffic observations, oldest first. */
  observations: Array<{ observedAt: string; traffic: number }>;
}

/** A matched trend to store for one workspace (see Repository.replaceLiveTrends). */
export type LiveTrendInput = Omit<Trend, "id" | "origin" | "signalId" | "expiresAt"> & { signalId: string; expiresAt: string };

/** A business's service area: where its customers are, for local trends (src/lib/trends/location). One primary row per workspace. */
export interface WorkspaceLocation {
  id: string;
  workspaceId: string;
  isPrimary: boolean;
  countryCode: string;
  /** ISO 3166-2, e.g. IN-MH. */
  stateCode: string;
  stateName: string;
  district?: string;
  city: string;
  /** Canonical spelling of the city (Bengaluru, not Bangalore). */
  cityCanonical: string;
  locality?: string;
  pincode?: string;
  lat?: number;
  lng?: number;
  /** "pincode" | "manual" | "backfill" */
  geoSource: string;
  /** ISO 639-1 codes of the customers' languages, most important first. */
  customerLanguages: string[];
  serviceRadiusKm: number;
  /** Set when the owner confirmed the area; backfilled rows stay unconfirmed. */
  confirmedAt?: string | null;
}

export type WorkspaceLocationInput = Omit<WorkspaceLocation, "id" | "workspaceId">;

/** One trend source's health for one region and day (src/lib/trends/health.ts). */
export interface SourceHealthDay {
  source: string;
  region: string;
  /** YYYY-MM-DD, UTC. */
  day: string;
  attempts: number;
  ok: number;
  empty: number;
  error: number;
  http429: number;
  /** The most recent latencies, for the percentiles. */
  latencySamples: number[];
  p50Ms: number;
  p95Ms: number;
  /** Items in the latest successful answer. */
  itemCount: number;
}

/** A festival or local event (data/local-events, extendable in the LocalEvent table) — see src/lib/trends/events.ts. */
export interface LocalEvent {
  id: string;
  name: string;
  aliases: string[];
  kind: "festival" | "national" | "observance" | "local";
  /** ISO 3166-2 codes (IN-WB). Empty together with `cities` = national. */
  states: string[];
  /** City slugs (kolkata). */
  cities: string[];
  /** YYYY-MM-DD, India time. */
  startDate: string;
  endDate: string;
  year: number;
  /** Start offering it this many days before `startDate`. */
  leadDays: number;
  peakDays: number;
  /** Industry → 0..1: how naturally that kind of business can join in. */
  industryAffinity: Record<string, number>;
  /** "solemn": safe to mention, never promotional. */
  sensitivity: "celebration" | "solemn";
  source: string;
}

export interface CompetitorPost {
  id: string;
  title: string;
  format: ContentFormat;
  category: ContentCategory;
  platform: Platform;
  publishedAt: string;
  likes: number;
  comments: number;
  shares: number;
  reach: number;
  engagementRate: number;
}

export interface Competitor {
  id: string;
  workspaceId: string;
  name: string;
  handle: string;
  platform: Platform;
  location: string;
  followers: number;
  followerHistory: number[]; // 26 weeks
  postsPerWeek: number;
  avgEngagementRate: number;
  avgReach: number;
  topTopics: string[];
  formatMix: Record<ContentFormat, number>; // percentage
  categoryMix: Partial<Record<ContentCategory, number>>;
  trendAdoption: number; // 0-100
  recentPosts: CompetitorPost[];
  color: string;
  addedAt: string;
}

export type CalendarStatus = "idea" | "draft" | "ready" | "scheduled" | "published";
export const CALENDAR_STATUSES: CalendarStatus[] = ["idea", "draft", "ready", "scheduled", "published"];

export interface CalendarItem {
  id: string;
  workspaceId: string;
  title: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  platform: Platform;
  format: ContentFormat;
  category: ContentCategory;
  status: CalendarStatus;
  notes?: string;
  predictedScore?: number;
  source: "manual" | "ai" | "trend";
}

export interface Insight {
  id: string;
  title: string;
  body: string;
  impact: "high" | "medium" | "low";
  metric?: string;
  delta?: number;
  category: "performance" | "timing" | "format" | "audience" | "trend" | "competitor";
}

export interface RecommendedAction {
  id: string;
  title: string;
  description: string;
  effort: "low" | "medium" | "high";
  expectedLift: string;
  href?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  suggestions?: string[];
}

export interface DashboardSummary {
  totalReach: number;
  reachDelta: number;
  engagementRate: number;
  engagementDelta: number;
  followerGrowth: number;
  followerGrowthDelta: number;
  contentScore: number;
  contentScoreDelta: number;
  followers: number;
  postsThisPeriod: number;
}

export const PLATFORM_META: Record<Platform, { label: string; color: string; short: string }> = {
  instagram: { label: "Instagram", color: "#E1306C", short: "IG" },
  facebook: { label: "Facebook", color: "#1877F2", short: "FB" },
  youtube: { label: "YouTube", color: "#FF0000", short: "YT" },
  linkedin: { label: "LinkedIn", color: "#0A66C2", short: "LI" },
};

export const FORMAT_META: Record<ContentFormat, { label: string }> = {
  reel: { label: "Reel" },
  carousel: { label: "Carousel" },
  image: { label: "Image" },
  story: { label: "Story" },
  video: { label: "Video" },
  text: { label: "Text" },
};

export const CATEGORY_META: Record<ContentCategory, { label: string }> = {
  educational: { label: "Educational" },
  promotional: { label: "Promotional" },
  "behind-the-scenes": { label: "Behind the Scenes" },
  testimonial: { label: "Testimonial" },
  "myth-busting": { label: "Myth Busting" },
  "before-after": { label: "Before / After" },
  faq: { label: "FAQ" },
  trend: { label: "Trend" },
  community: { label: "Community" },
};

export const STATUS_META: Record<CalendarStatus, { label: string; color: string }> = {
  idea: { label: "Idea", color: "var(--muted-foreground)" },
  draft: { label: "Draft", color: "var(--chart-5)" },
  ready: { label: "Ready", color: "var(--chart-2)" },
  scheduled: { label: "Scheduled", color: "var(--chart-1)" },
  published: { label: "Published", color: "var(--chart-4)" },
};

export type WorkspaceRole = "OWNER" | "MEMBER" | "VIEWER";

export interface User {
  id: string;
  email: string;
  fullName?: string | null;
  avatarUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMembership {
  id: string;
  userId: string;
  workspaceId: string;
  role: WorkspaceRole;
  createdAt: string;
  updatedAt: string;
  workspace?: Workspace;
}

export type ActiveWorkspaceContext =
  | {
      mode: "authenticated";
      user: User;
      workspace: Workspace;
      role: WorkspaceRole;
      memberships: Array<{ role: WorkspaceRole; workspace: Workspace }>;
    }
  | {
      mode: "onboarding";
      user: User;
      workspace: null;
      role: null;
      memberships: [];
    }
  | {
      mode: "demo";
      user: null;
      workspace: Workspace;
      role: "VIEWER";
      memberships: [];
    }
  | {
      mode: "unauthenticated";
      user: null;
      workspace: null;
      role: null;
      memberships: [];
    };

/* ---------------------------------------------------------------------------------------------- */
/* Business co-worker                                                                              */
/* ---------------------------------------------------------------------------------------------- */

export type BriefStatus = "generating" | "ready" | "failed";

export interface WebSource {
  title: string;
  url: string;
  snippet: string;
}

/** The co-worker's business brief: trends, products to stock, competitive moves, weekly plan. */
export interface CoworkerBrief {
  id: string;
  workspaceId: string;
  status: BriefStatus;
  /** Validated by `coworkerBriefContentSchema` in `@/lib/coworker/schemas`; null while generating. */
  content: unknown;
  sources: WebSource[];
  provider: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CoworkerBriefUpdate = Partial<Pick<CoworkerBrief, "status" | "content" | "sources" | "provider" | "error">>;

/* ---------------------------------------------------------------------------------------------- */
/* Customers / patients and the per-business assistant                                             */
/* ---------------------------------------------------------------------------------------------- */

export interface Customer {
  id: string;
  workspaceId: string;
  name: string;
  phone: string;
  email: string;
  /** Business-only notes (condition, preferences). Shown to the assistant for this customer only. */
  notes: string;
  tags: string[];
  /** When the customer agreed to receive messages and have their data processed (DPDP). */
  consentAt: string | null;
  consentNote: string;
  /** Secret for the customer's private portal link (`/c/<token>`). Rotating it revokes old links. */
  accessToken: string;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CustomerInput = Pick<Customer, "name" | "phone" | "email" | "notes" | "tags" | "consentAt" | "consentNote">;
export type CustomerUpdate = Partial<CustomerInput & Pick<Customer, "accessToken" | "lastSeenAt">>;

export type CustomerMessageKind = "tip" | "prescription" | "reminder" | "note" | "chat";
export const CUSTOMER_MESSAGE_KINDS: CustomerMessageKind[] = ["tip", "prescription", "reminder", "note", "chat"];
export type CustomerMessageSender = "business" | "customer" | "assistant";

export interface PrescriptionItem {
  medicine: string;
  dose: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export interface PrescriptionData {
  doctorName: string;
  /** Medical council registration number — required on Indian prescriptions. */
  registrationNumber: string;
  diagnosis: string;
  items: PrescriptionItem[];
  advice: string;
  followUp: string;
}

export interface CustomerMessage {
  id: string;
  workspaceId: string;
  customerId: string;
  kind: CustomerMessageKind;
  sender: CustomerMessageSender;
  title: string;
  body: string;
  /** Kind-specific payload, e.g. PrescriptionData for prescriptions. */
  data: Record<string, unknown>;
  createdById: string | null;
  readAt: string | null;
  createdAt: string;
}

export type CustomerMessageInput = Pick<CustomerMessage, "kind" | "sender" | "title" | "body" | "data"> & { createdById?: string | null };

/** How the business's customer-facing assistant behaves. */
export interface AssistantSettings {
  workspaceId: string;
  enabled: boolean;
  /** Display name, e.g. "SmileCare Assistant". Empty → "<business> Assistant". */
  name: string;
  greeting: string;
  /** Extra rules from the business (hours, what not to discuss, escalation number). */
  instructions: string;
  updatedAt: string;
}

export type AssistantSettingsUpdate = Partial<Pick<AssistantSettings, "enabled" | "name" | "greeting" | "instructions">>;

/* ---------------------------------------------------------------------------------------------- */
/* Stock & margins                                                                                 */
/* ---------------------------------------------------------------------------------------------- */

export interface Product {
  id: string;
  workspaceId: string;
  name: string;
  category: string;
  /** Unit the price refers to, e.g. "pack", "strip", "kg". */
  unit: string;
  mrp: number;
  /** What the business actually charges (≤ MRP). */
  sellingPrice: number;
  stock: number;
  reorderLevel: number;
  /** Units sold per month (estimate or from billing); drives "worth carrying". */
  monthlySales: number;
  /** Nearest expiry of the stock on hand (YYYY-MM-DD), for medicines and food. */
  expiryDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ProductInput = Omit<Product, "id" | "workspaceId" | "createdAt" | "updatedAt">;

export interface SupplierQuote {
  id: string;
  workspaceId: string;
  productId: string;
  /** Wholesaler / distributor / stockist name. */
  supplier: string;
  phone: string;
  /** Invoice price per unit before schemes. */
  costPrice: number;
  /** "Buy X get Y free" scheme, e.g. 10 + 1. 0 = none. */
  schemeBuy: number;
  schemeFree: number;
  /** Extra cash/trade discount on the invoice, in percent. */
  discountPct: number;
  /** Days of credit the supplier gives. */
  creditDays: number;
  minOrderQty: number;
  notes: string;
  updatedAt: string;
}

export type SupplierQuoteInput = Omit<SupplierQuote, "id" | "workspaceId" | "productId" | "updatedAt">;

/* ---------------------------------------------------------------------------------------------- */
/* Appointments                                                                                    */
/* ---------------------------------------------------------------------------------------------- */

export type AppointmentStatus = "booked" | "confirmed" | "completed" | "no-show" | "cancelled";
export const APPOINTMENT_STATUSES: AppointmentStatus[] = ["booked", "confirmed", "completed", "no-show", "cancelled"];

export interface Appointment {
  id: string;
  workspaceId: string;
  customerId: string;
  /** ISO date-time. */
  startsAt: string;
  durationMin: number;
  service: string;
  status: AppointmentStatus;
  /** When a reminder was last sent (opened in WhatsApp/SMS). */
  remindedAt: string | null;
  /** Next visit due (recall / review), YYYY-MM-DD. */
  followUpOn: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type AppointmentInput = Pick<Appointment, "customerId" | "startsAt" | "durationMin" | "service" | "status" | "followUpOn" | "notes">;
export type AppointmentUpdate = Partial<AppointmentInput & Pick<Appointment, "remindedAt">>;
