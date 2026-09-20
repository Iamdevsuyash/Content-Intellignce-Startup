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
}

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
