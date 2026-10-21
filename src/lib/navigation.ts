import {
  BarChart3,
  Bot,
  Briefcase,
  CalendarClock,
  CalendarDays,
  Clapperboard,
  Gauge,
  HeartHandshake,
  Images,
  LayoutDashboard,
  Lightbulb,
  MessageCircle,
  MessageCircleHeart,
  Package,
  Settings,
  Sparkles,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { FEATURES, type FeatureKey } from "@/lib/features";
import type { NavKey } from "@/lib/nav-keys";
import { hasFeature, offeredTo, type FeatureKey as PlanFeature } from "@/lib/plans";
import type { Industry } from "@/lib/types";

export interface NavItem {
  key: NavKey;
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
  badge?: string;
  /** Optional module this page belongs to; hidden while its flag is off. */
  feature?: FeatureKey;
  /** Plan feature that unlocks this page; omitted = every plan. */
  plan?: PlanFeature;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { key: "dashboard", label: "Overview", href: "/dashboard", icon: LayoutDashboard, description: "Reach, engagement, growth and AI insights", feature: "dashboard" },
  { key: "coworker", label: "Co-worker", href: "/coworker", icon: Briefcase, description: "Trends, products to stock, competitive moves and a weekly plan", badge: "AI", feature: "coworker", plan: "coworker" },
  { key: "analytics", label: "Analytics", href: "/analytics", icon: BarChart3, description: "Every post, filtered, sorted and explained", feature: "analytics", plan: "analytics" },
  { key: "ideas", label: "Content Ideas", href: "/ideas", icon: Lightbulb, description: "AI-recommended ideas ranked by opportunity", plan: "content" },
  { key: "trends", label: "Trends", href: "/trends", icon: TrendingUp, description: "Trend intelligence engine", feature: "trends", plan: "content" },
  { key: "predict", label: "Predict Performance", href: "/predict", icon: Gauge, description: "Score an idea before you post", feature: "predict", plan: "predict" },
  { key: "competitors", label: "Competitors", href: "/competitors", icon: Users, description: "Benchmark and content gap analysis", feature: "competitors", plan: "competitors" },
  { key: "calendar", label: "Content Calendar", href: "/calendar", icon: CalendarDays, description: "Plan, drag, schedule and publish", feature: "calendar", plan: "content" },
  { key: "generator", label: "Create Post", href: "/generator", icon: Sparkles, description: "Branded posts, short videos, captions and reel scripts", badge: "AI", plan: "content" },
  { key: "strategist", label: "AI Strategist", href: "/strategist", icon: Bot, description: "Chat with your content strategist", badge: "AI", feature: "strategist", plan: "strategist" },
  { key: "customers", label: "Customers", href: "/customers", icon: MessageCircleHeart, description: "Tips, reminders, prescriptions and your 24×7 assistant", feature: "customers", plan: "customers" },
  { key: "appointments", label: "Appointments", href: "/appointments", icon: CalendarClock, description: "Today's list, one-tap reminders, no-shows and follow-ups", feature: "appointments", plan: "appointments" },
  { key: "stock", label: "Stock & Margins", href: "/stock", icon: Package, description: "True margin per wholesaler, best supplier, reorder and expiry alerts", feature: "stock", plan: "stock" },
  { key: "retention", label: "Customer Follow-ups", href: "/retention", icon: HeartHandshake, description: "Personal reminders and check-ins for each customer on WhatsApp", feature: "retention" },
  { key: "whatsapp", label: "WhatsApp Campaigns", href: "/whatsapp", icon: MessageCircle, description: "Send one offer or update to many opted-in customers", feature: "whatsappMarketing" },
  { key: "editor", label: "Video Studio", href: "/editor", icon: Clapperboard, description: "Cut and polish your own videos and photos", feature: "videoEditor" },
  { key: "assets", label: "Brand Assets", href: "/assets", icon: Images, description: "Logo, photos and generated images", plan: "content" },
  { key: "settings", label: "Settings", href: "/settings", icon: Settings, description: "Workspace, plan and AI provider" },
];

export const NAV_ITEMS = ALL_NAV_ITEMS.filter((item) => !item.feature || FEATURES[item.feature]);

export interface ResolvedNavItem extends NavItem {
  locked: boolean;
}

/** Navigation for a workspace: hides what its kind of business never gets, marks what its plan lacks. */
export function navFor(ws: { industry: Industry; plan?: string | null }): ResolvedNavItem[] {
  return NAV_ITEMS.filter((n) => !n.plan || offeredTo(ws.industry, n.plan)).map((n) => ({
    ...n,
    locked: Boolean(n.plan && !hasFeature(ws, n.plan)),
  }));
}

export { navMessageKeys, type NavKey } from "@/lib/nav-keys";
