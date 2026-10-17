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
  { value: "fitness", label: "Fitness & Wellness" },
  { value: "beauty", label: "Beauty & Skincare" },
  { value: "real-estate", label: "Real Estate" },
  { value: "education", label: "Education & Coaching" },
  { value: "restaurant", label: "Food & Restaurant" },
  { value: "personal-brand", label: "Personal Brand / Creator" },
  { value: "ecommerce", label: "E-commerce / D2C" },
  { value: "finance", label: "Finance & Advisory" },
];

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
  language: "English",
  colors: [],
  headingFont: "Poppins",
  bodyFont: "Inter",
  guidelines: "",
  logoAssetId: null,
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
  /** Subscription plan id (see `@/lib/plans`); unknown values behave as "starter". */
  plan: string;
  brand: BrandProfile;
}

/** Fields accepted when creating a workspace; brand fields fall back to DEFAULT_BRAND. */
export type WorkspaceInput = Omit<Workspace, "id" | "brand" | "plan"> & { plan?: string; brand?: Partial<BrandProfile> };
export type WorkspaceUpdate = Partial<Omit<Workspace, "id" | "brand">> & { brand?: Partial<BrandProfile> };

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
  description: string;
  tags: string[];
  /** Required credit line for stock assets (e.g. "Photo by X on Pexels"). */
  attribution: string | null;
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export type AssetInput = Omit<Asset, "id" | "workspaceId" | "usageCount" | "lastUsedAt" | "createdAt">;
export type AssetUpdate = Partial<Pick<Asset, "type" | "description" | "tags">>;

/* ---------------------------------------------------------------------------------------------- */
/* Content generation                                                                              */
/* ---------------------------------------------------------------------------------------------- */

export type GenerationFormat = "image_post";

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
}

export interface GenerationInput {
  topic: string;
  platform: Platform;
  tone?: Tone;
  /** Extra direction from the user (offer, event, date). */
  notes?: string;
  /** Assets the user wants used; the asset-selection stage may add more. */
  assetIds?: string[];
  /** Live trend the post rides on (from trend intelligence, `@/lib/trend-intel`). */
  trend?: GenerationTrend;
}

/** A matched live trend handed to the content pipeline. */
export interface GenerationTrend {
  title: string;
  /** The business-specific take on the trend. */
  angle: string;
  hook: string;
  localConnection: string;
  format: "meme" | "reel" | "carousel" | "image" | "story";
  /** Meme panel layout / video beat / carousel outline to reuse. */
  formatNotes?: string;
  /** Original image direction (never a copy of the trend picture). */
  visualIdea: string;
  hashtags: string[];
  /** Platforms the trend was found on. */
  sources: string[];
  url?: string;
  /** "solemn": a respectful message, no offers or promotional tone. */
  tone?: "solemn";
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
  relatedHashtags: string[];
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
/* Live trend scans                                                                                */
/* ---------------------------------------------------------------------------------------------- */

export type TrendScanStatus = "running" | "ready" | "failed";

/** One run of the live trend pipeline for a workspace: scrape → rank → match. */
export interface TrendScan {
  id: string;
  workspaceId: string;
  status: TrendScanStatus;
  /** Location the scan was run for (business location at the time). */
  location: string;
  /** `TrendScanContent` from `@/lib/trend-intel`; null while running. */
  content: unknown;
  provider: string | null;
  error: string | null;
  /** Ranking algorithm that produced the shown results ("v1" | "v2"). */
  rankVersion?: string;
  /** Version id and values of the source weights the scan ran with (audit + shadow mode). */
  weightsVersion?: string | null;
  weightsSnapshot?: unknown;
  createdAt: string;
  updatedAt: string;
}

export type TrendScanUpdate = Partial<Pick<TrendScan, "status" | "content" | "provider" | "error" | "rankVersion" | "weightsVersion" | "weightsSnapshot">>;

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
