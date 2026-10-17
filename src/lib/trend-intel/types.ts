/**
 * Live trend intelligence — shared contracts.
 *
 *   sources (one adapter per platform) → TrendSignal[] → rank (momentum, locality, recency,
 *   cross-source corroboration, safety) → RankedTrend[] → match (business fit, LLM + rules)
 *   → TrendMatch[] → GenerationInput.trend → content pipeline
 *
 * Signals are platform-agnostic: every adapter maps what it scrapes onto the same shape so
 * ranking and matching never know which site a trend came from.
 */
import type { Industry } from "@/lib/types";

export const TREND_SOURCE_IDS = [
  "google-trends",
  "google-news",
  "google-suggest",
  "reddit",
  "x",
  "youtube-shorts",
  "instagram",
  "linkedin",
  "memes",
  "local-conditions",
  "calendar",
] as const;
export type TrendSourceId = (typeof TREND_SOURCE_IDS)[number];

/** What kind of thing is trending. Drives how it can be used in content. */
export type SignalKind =
  | "search" // people are searching for it (Google Trends, autocomplete)
  | "hashtag" // a tag with volume (Instagram, X)
  | "topic" // a discussed subject (Reddit, X, LinkedIn)
  | "news" // a local / national story
  | "video" // a short video that is getting views (YouTube Shorts)
  | "meme" // a meme or meme template people are remixing
  | "condition" // weather, air quality, season — local context, not a post
  | "event"; // a festival or local event with a date (calendar source)

/** Where the signal applies, most specific first. Local signals rank higher. */
export type LocalityLevel = "city" | "region" | "country" | "global";

/** Finer than `LocalityLevel`: adds "locality" (neighbourhood/PIN) and calls "region" "state". */
export type GeoLevel = "locality" | "city" | "state" | "country" | "global";

export interface TrendSignal {
  /** Stable id: `${source}:${hash of the normalised title}`. */
  id: string;
  source: TrendSourceId;
  kind: SignalKind;
  title: string;
  /** Short context (news snippet, post text, why it matters). */
  summary?: string;
  url?: string;
  /** Preview picture (meme, thumbnail, news photo). Third-party content: reference only. */
  imageUrl?: string;
  /** Name of the site/creator that owns `imageUrl`, for attribution. */
  imageCredit?: string;
  hashtags: string[];
  locality: { level: LocalityLevel; name: string };
  /** Raw popularity in the source's own unit (views, searches, posts, rank-derived). */
  metrics: {
    views?: number;
    searches?: number;
    posts?: number;
    comments?: number;
    /** 1 = top of the list. */
    rank?: number;
    /** Hours the item has stayed on a trending list (X). */
    persistenceHours?: number;
    /** 0–100 strength for signals without a volume (weather, air quality). */
    intensity?: number;
  };
  /** Content format hint, e.g. "meme template", "POV short", "listicle", "explainer". */
  format?: string;
  language?: string;
  publishedAt?: string;
  fetchedAt: string;
  /** Additive (v2): finer geography than `locality`; filled by `collect` when a source does not set it. */
  geoLevel?: GeoLevel;
  /** Additive (v2): hierarchical key such as `IN-MH:pune`. */
  geoKey?: string;
  /** Additive (v2): ISO 639-1 language of the signal (mirrors `language`). */
  lang?: string;
  /** Additive (v2): 1-based position in the source's own list. */
  sourceRank?: number;
  /** Calendar events: "solemn" items pass safety but must not be used with a promotional tone. */
  sensitivity?: Sensitivity;
  /** Calendar events: 0–1 affinity of the query's industry with this event (festival gifting, sweets…). */
  affinity?: number;
}

export type Sensitivity = "celebration" | "solemn";

export interface ResolvedLocation {
  city: string;
  region: string;
  /** ISO 3166-2 code for Google Trends sub-national RSS (e.g. IN-UP), when known. */
  regionCode?: string;
  /** ISO 3166-1 alpha-2, e.g. "IN". */
  country: string;
  countryName: string;
  /** Google News / Trends language, e.g. "en-IN". */
  hl: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  /** Additive (v2) hyper-local fields, set when the workspace has a confirmed `WorkspaceLocation`. */
  district?: string;
  locality?: string;
  pincode?: string;
  /** ISO 639-1 codes of the customers' languages, most important first. */
  languages?: string[];
  serviceRadiusKm?: number;
  /** Hierarchical keys, general to specific: `["IN", "IN-MH", "IN-MH:pune", "IN-MH:pune:411038"]`. */
  geoKeys?: string[];
  /** Where each source should look; built by `resolveWorkspaceGeo`. */
  targets?: SourceTargets;
}

export interface NewsTarget {
  hl: string;
  gl: string;
  ceid: string;
  /** ISO 639-1 language of this edition. */
  lang: string;
  /** Search query for the edition (city, locality, native-script aliases). */
  query: string;
}

export interface SourceTargets {
  googleNews: NewsTarget[];
  /** Tried in order until one yields enough items: state, then country. */
  trendsRss: { geo: string; level: "state" | "country" }[];
  suggest: { gl: string; hl: string; place: string; extraPlaces: string[] };
  weather: { latitude: number; longitude: number } | null;
  /** Static, validated city subreddits (Reddit is opt-in). */
  reddit: string[];
  /** X WOEID for the city or country. Unverified table. */
  xWoeid?: { id: number; verified: false };
}

/** A business's confirmed service area (a workspace can have several; one is primary). */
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
  /** "pincode" | "geocode" | "manual" | "backfill" */
  geoSource: string;
  customerLanguages: string[];
  serviceRadiusKm: number;
  metroCluster?: string;
  xWoeid?: number;
  /** Set when the owner confirmed the area; backfilled rows stay unconfirmed. */
  confirmedAt?: string | null;
}

export type WorkspaceLocationInput = Omit<WorkspaceLocation, "id" | "workspaceId">;

/** Input to every source adapter. Built once per scan from the business profile. */
export interface TrendQuery {
  location: ResolvedLocation;
  industry: Industry;
  /** Business vocabulary (industry words + services), used for niche searches. */
  keywords: string[];
  /** Seed hashtags for the industry (no #). */
  seedHashtags: string[];
  /** Industry subreddits (without r/). */
  subreddits: string[];
  /** Customers' languages (ISO 639-1), most important first. */
  languages?: string[];
  /** The place under every spelling and script (Banaras, बनारस, Lanka…), for queries and relevance. */
  placeAliases?: string[];
  /** Max signals each source should return. */
  limit: number;
  /** Clock for date-based sources (calendar); defaults to now. Passed in so scans are reproducible. */
  now?: number;
  signal?: AbortSignal;
}

export interface TrendSource {
  id: TrendSourceId;
  label: string;
  /** Platform the data describes (shown in the UI). */
  platform: string;
  fetch(query: TrendQuery): Promise<SourceFetchResult>;
}

export interface SourceFetchResult {
  signals: TrendSignal[];
  /** Which route produced the data (e.g. "graph-api", "rss", "best-hashtags"). */
  via?: string;
}

export interface SourceReport {
  source: TrendSourceId;
  label: string;
  status: "ok" | "empty" | "error" | "skipped";
  count: number;
  latencyMs: number;
  /** Which route produced the data (e.g. "graph-api", "public-web", "best-hashtags"). */
  via?: string;
  error?: string;
  cached?: boolean;
  /** Why a source did not run (`status: "skipped"`), e.g. "disabled by default (legal review)". */
  note?: string;
}

/** A trend after cross-source clustering and scoring. */
export interface RankedTrend {
  id: string;
  title: string;
  kind: SignalKind;
  /** 0–100 combined score: momentum × locality × recency × corroboration. */
  score: number;
  momentum: number;
  locality: TrendSignal["locality"];
  sources: TrendSourceId[];
  hashtags: string[];
  summary?: string;
  url?: string;
  imageUrl?: string;
  imageCredit?: string;
  format?: string;
  /** Sensitive stories (death, crime, disaster, politics, religion conflicts) are never used. */
  safety: { safe: boolean; reason?: string };
  /** "solemn" calendar events are safe to mention but never with a promotional tone. */
  sensitivity?: Sensitivity;
  /** Highest industry affinity (0–1) among the cluster's calendar signals. */
  affinity?: number;
  /** Rank v2: weighted reciprocal-rank-fusion score before normalisation. */
  fused?: number;
  /** Rank v2: 0–100 popularity against the source baseline (or within the scan). */
  popularity?: number;
  /** Deterministic keyword relevance to the business, 0–100. */
  relevance: number;
  signals: TrendSignal[];
}

export const TREND_POST_FORMATS = ["meme", "reel", "carousel", "image", "story"] as const;
export type TrendPostFormat = (typeof TREND_POST_FORMATS)[number];

/** A trend chosen for this business, with the angle that makes it relevant. */
export interface TrendMatch {
  trendId: string;
  title: string;
  /** 0–100: how naturally this business can ride the trend. */
  fitScore: number;
  /** The business-specific take on the trend. */
  angle: string;
  hook: string;
  /** Why it lands with the local audience. */
  localConnection: string;
  format: TrendPostFormat;
  /** Meme / video structure to reuse, e.g. "two-panel 'expectation vs reality'". */
  formatNotes?: string;
  /** Visual direction for the image model (original image, never a copy). */
  visualIdea: string;
  hashtags: string[];
  risk: "low" | "medium" | "high";
  sources: TrendSourceId[];
  url?: string;
  imageUrl?: string;
  imageCredit?: string;
  /** Matching v2: the sub-scores `fitScore` is computed from (each 1–5; effort 1 = easy). */
  scores?: { relevance: number; localConnection: number; timeliness: number; brandSafety: number; effort: number };
  /** Matching v2: why the scores are what they are. */
  scoreReason?: string;
  /** "solemn": respectful tone only, no offers or promotion. */
  tone?: "solemn";
}

/** The ranking that was computed beside the served one (TREND_SHADOW_MODE). */
export interface ShadowRank {
  rankVersion: "v1" | "v2";
  weightsVersion: string;
  /** Top ranked trends of that version (member signals dropped). */
  trends: RankedTrend[];
  candidateIds: string[];
  /** Overlap of the two rankings' top 10 (1 = identical set). */
  overlapTop10: number;
}

export interface TrendScanContent {
  location: ResolvedLocation;
  /** Sources queried, with health — makes scraper breakage visible. */
  reports: SourceReport[];
  /** Top ranked trends (safe and unsafe; the UI hides unsafe ones by default). */
  trends: RankedTrend[];
  matches: TrendMatch[];
  summary: string;
  provider: string;
  mock: boolean;
  totalSignals: number;
  durationMs: number;
  /** Which ranking produced `trends` and `matches` ("v1" when absent). */
  rankVersion?: "v1" | "v2";
  shadow?: ShadowRank;
}
