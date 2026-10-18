/**
 * Plans and feature access — the single place that decides what a workspace can use.
 *
 * Every sellable feature is registered once with the segments it is built for (clinics and/or
 * businesses) and the lowest plan that includes it. Navigation, pages and API routes all ask
 * `hasFeature`, so packaging can change here without touching feature code.
 *
 * Billing is not integrated yet: the plan is a column on Workspace, changed by the owner in
 * Settings → Plan (or by an admin). Prices are list prices shown in the UI.
 */
import { FEATURES as MODULES, type FeatureKey as ModuleKey } from "@/lib/features";
import type { Industry } from "@/lib/types";

export type Segment = "clinic" | "business";
export type PlanId = "starter" | "growth" | "pro";
export const PLAN_IDS: PlanId[] = ["starter", "growth", "pro"];

export interface Plan {
  id: PlanId;
  name: string;
  /** Monthly list price in INR. */
  priceInr: number;
  tagline: Record<Segment, string>;
}

export const PLANS: Record<PlanId, Plan> = {
  starter: {
    id: "starter",
    name: "Starter",
    priceInr: 999,
    tagline: { clinic: "Branded posts and a content plan for your clinic", business: "Branded posts and a content plan for your shop" },
  },
  growth: {
    id: "growth",
    name: "Growth",
    priceInr: 2499,
    tagline: { clinic: "Plus your AI co-worker, patient assistant and appointment reminders", business: "Plus your AI co-worker, customer assistant and margin tracking" },
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceInr: 4999,
    tagline: { clinic: "Everything, including pharmacy stock and expiry alerts", business: "Everything, including appointments for service businesses" },
  },
};

export type FeatureKey =
  | "content"
  | "analytics"
  | "predict"
  | "competitors"
  | "strategist"
  | "coworker"
  | "customers"
  | "prescriptions"
  | "appointments"
  | "stock";

export interface FeatureDef {
  key: FeatureKey;
  label: string;
  /** Lowest plan per segment; a segment that is missing does not get the feature at all. */
  minPlan: Partial<Record<Segment, PlanId>>;
  /** One line for the plan table and upgrade prompts. */
  pitch: Record<Segment, string>;
}

export const FEATURES: Record<FeatureKey, FeatureDef> = {
  content: {
    key: "content",
    label: "Content studio",
    minPlan: { clinic: "starter", business: "starter" },
    pitch: { clinic: "Branded posts, ideas, trends and calendar", business: "Branded posts, ideas, trends and calendar" },
  },
  analytics: {
    key: "analytics",
    label: "Analytics",
    minPlan: { clinic: "starter", business: "starter" },
    pitch: { clinic: "See which posts bring patients", business: "See which posts bring customers" },
  },
  predict: {
    key: "predict",
    label: "Performance predictor",
    minPlan: { clinic: "growth", business: "growth" },
    pitch: { clinic: "Score a post before you publish", business: "Score a post before you publish" },
  },
  competitors: {
    key: "competitors",
    label: "Competitor intelligence",
    minPlan: { clinic: "growth", business: "growth" },
    pitch: { clinic: "What nearby clinics post and where they're weak", business: "What nearby shops post and where they're weak" },
  },
  strategist: {
    key: "strategist",
    label: "AI content strategist",
    minPlan: { clinic: "starter", business: "starter" },
    pitch: { clinic: "Ask what to post and why", business: "Ask what to post and why" },
  },
  coworker: {
    key: "coworker",
    label: "Business co-worker",
    minPlan: { clinic: "growth", business: "growth" },
    pitch: { clinic: "Trends in your speciality, products to stock, a weekly plan", business: "Trends in your trade, products to stock, a weekly plan" },
  },
  customers: {
    key: "customers",
    label: "Customer assistant",
    minPlan: { clinic: "growth", business: "growth" },
    pitch: { clinic: "Care tips and a 24×7 assistant on each patient's private page", business: "Tips, offers and a 24×7 assistant on each customer's private page" },
  },
  prescriptions: {
    key: "prescriptions",
    label: "Digital prescriptions",
    minPlan: { clinic: "growth" },
    pitch: { clinic: "Send prescriptions the assistant can explain", business: "" },
  },
  appointments: {
    key: "appointments",
    label: "Appointments & reminders",
    minPlan: { clinic: "growth", business: "pro" },
    pitch: { clinic: "One-tap WhatsApp reminders, no-show tracking, follow-ups due", business: "Bookings, reminders and no-show tracking for salons, gyms and services" },
  },
  stock: {
    key: "stock",
    label: "Stock & margins",
    minPlan: { clinic: "pro", business: "growth" },
    pitch: { clinic: "Pharmacy counter stock, expiry alerts, best supplier per item", business: "True margin per wholesaler, best supplier, low-stock alerts" },
  },
};

export function segmentOf(industry: Industry): Segment {
  return industry.startsWith("healthcare") ? "clinic" : "business";
}

export function normalizePlan(plan: string | null | undefined): PlanId {
  return PLAN_IDS.includes(plan as PlanId) ? (plan as PlanId) : "starter";
}

export function hasFeature(ws: { industry: Industry; plan?: string | null }, key: FeatureKey): boolean {
  const min = FEATURES[key].minPlan[segmentOf(ws.industry)];
  if (!min) return false;
  return PLAN_IDS.indexOf(normalizePlan(ws.plan)) >= PLAN_IDS.indexOf(min);
}

/** Product module (src/lib/features.ts) each plan feature belongs to; while its flag is off the feature does not exist. */
const MODULE_OF: Partial<Record<FeatureKey, ModuleKey>> = {
  analytics: "analytics",
  predict: "predict",
  competitors: "competitors",
  strategist: "strategist",
  coworker: "coworker",
  customers: "customers",
  prescriptions: "customers",
  appointments: "appointments",
  stock: "stock",
};

export function moduleEnabled(key: FeatureKey): boolean {
  const mod = MODULE_OF[key];
  return !mod || MODULES[mod];
}

/** Whether the feature exists for this segment at any plan (else it is hidden, not locked). */
export function offeredTo(industry: Industry, key: FeatureKey) {
  return Boolean(FEATURES[key].minPlan[segmentOf(industry)]);
}

export function requiredPlan(industry: Industry, key: FeatureKey): PlanId | null {
  return FEATURES[key].minPlan[segmentOf(industry)] ?? null;
}

/** Features a plan includes for a segment, for the plan table. */
export function planFeatures(segment: Segment, plan: PlanId): FeatureDef[] {
  return Object.values(FEATURES).filter((f) => {
    const min = f.minPlan[segment];
    return min && PLAN_IDS.indexOf(plan) >= PLAN_IDS.indexOf(min);
  });
}
