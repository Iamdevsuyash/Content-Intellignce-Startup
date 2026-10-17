/**
 * Optional product modules. The MVP ships with these off; each one lives on its own
 * `feature/<key>` branch, which restores the module's pages, components and API routes
 * and flips its flag here. Kept pages check these flags instead of linking to the
 * module directly, so the branches merge independently and without conflicts.
 *
 * Keep one flag per line with a comment line in between: git then merges flag flips
 * from different branches cleanly. See docs/MVP_SCOPE.md.
 */
export const FEATURES: Record<FeatureKey, boolean> = {
  /** Overview dashboard (/dashboard) — branch feature/dashboard */
  dashboard: false,
  /** Content analytics (/analytics) — branch feature/analytics */
  analytics: false,
  /** Trend discovery page (/trends) — branch feature/trends */
  trends: false,
  /** Performance predictor (/predict) — branch feature/predict */
  predict: false,
  /** Competitor benchmarking (/competitors) — branch feature/competitors */
  competitors: false,
  /** Content calendar and 30-day strategy (/calendar) — branch feature/calendar */
  calendar: false,
  /** AI strategist chat (/strategist) — branch feature/strategist */
  strategist: false,
  /** Publish finished posts to social platforms (generator, settings) — branch feature/publishing */
  publishing: false,
  /** Sync post performance back into recommendations (cron, ideas) — branch feature/publishing */
  performance: false,
  /** Patient/customer retention: assisted WhatsApp follow-ups (/retention) — see docs/plans/RETENTION.md */
  retention: false,
  /** Manual video editor: cut, transitions, hook/meme/follow-up templates (/editor) — see docs/plans/VIDEO_EDITOR.md */
  videoEditor: false,
};

export type FeatureKey =
  | "dashboard"
  | "analytics"
  | "trends"
  | "predict"
  | "competitors"
  | "calendar"
  | "strategist"
  | "publishing"
  | "performance"
  | "retention"
  | "videoEditor";

/** Where sign-in, onboarding and the demo entry land. */
export const HOME_PATH = FEATURES.dashboard ? "/dashboard" : "/generator";
