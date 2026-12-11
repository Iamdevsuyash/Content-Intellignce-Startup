/**
 * Product module flags. The MVP ships with the optional ones off; most live on their own
 * `feature/<key>` branch, which restores the module's pages, components and API routes
 * and flips its flag here. `publishing` and `performance` are built on `main`
 * and only need their flag. `videoEditor`, `retention` and `whatsappMarketing` are part of the MVP and are on. Kept pages check these flags instead of linking to the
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
  /** Publish finished posts to social platforms (generator, settings) — built on main, off for the MVP */
  publishing: false,
  /** Sync post performance back into recommendations (cron, ideas) — built on main, off for the MVP */
  performance: false,
  /** Patient/customer retention: assisted WhatsApp follow-ups (/retention) — part of the MVP, kept as a kill switch; see docs/plans/RETENTION.md */
  retention: true,
  /** Manual video editor: cut, transitions, hook/meme/follow-up templates (/editor) — part of the MVP, kept as a kill switch; see docs/plans/VIDEO_EDITOR.md */
  videoEditor: true,
  /** Business co-worker: weekly brief and chat (/coworker) — built on main, off for the MVP */
  coworker: false,
  /** Customer list, tips and the public customer portal + assistant (/customers, /c/[token]) — built on main, off for the MVP */
  customers: false,
  /** Appointments for clinics (/appointments) — built on main, off for the MVP */
  appointments: false,
  /** Stock & margins (/stock) — built on main, off for the MVP */
  stock: false,
  /** Paid plans: plan page, plan switch, upgrade prompts (/plan) — built on main, off until billing exists */
  plans: false,
  /** Bulk WhatsApp marketing campaigns through the Meta Cloud API (/whatsapp) — part of the MVP, kept as a kill switch; see docs/guides/WHATSAPP_MARKETING.md */
  whatsappMarketing: true,
  /** Two-way WhatsApp inbox: read customer replies, answer within 24 hours (/whatsapp, Inbox tab) — off until its migration is deployed; see docs/guides/WHATSAPP_MARKETING.md */
  whatsappInbox: false,
  /** Hinglish copy of trend ideas for EVERY business (businesses whose customers speak Hindi get it regardless); see docs/plans/TRENDS.md */
  hinglishIdeas: false,
  /** Plan payments by UPI QR, checked by a billing admin; needs `plans` on. While on, owners can no longer switch plans for free; see docs/guides/BILLING.md */
  billing: false,
  /** Drugs and Magic Remedies Act findings in the AYUSH (homeopathy, Ayurveda) compliance check — off until a lawyer has reviewed the rules; see docs/reference/LIMITATIONS.md */
  ayushRules: false,
  /** "Post on Google" under a finished image post: the post as a Google Business Profile update, posted by hand — part of the AI Generator, kept as a kill switch */
  googlePost: true,
  /** WhatsApp tracking links on posts (/w/<code>): open a chat with the business and count the taps — off until its migration is deployed; see docs/guides/USER_GUIDE.md */
  waLinks: false,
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
  | "videoEditor"
  | "coworker"
  | "customers"
  | "appointments"
  | "stock"
  | "plans"
  | "whatsappMarketing"
  | "whatsappInbox"
  | "hinglishIdeas"
  | "billing"
  | "ayushRules"
  | "googlePost"
  | "waLinks";

/** Where sign-in, onboarding and the demo entry land. */
export const HOME_PATH = FEATURES.dashboard ? "/dashboard" : "/generator";
