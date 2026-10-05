import {
  BarChart3,
  Bot,
  Briefcase,
  CalendarClock,
  CalendarDays,
  Gauge,
  HeartHandshake,
  Images,
  LayoutDashboard,
  Lightbulb,
  Package,
  Settings,
  Sparkles,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { hasFeature, offeredTo, segmentOf, type FeatureKey } from "@/lib/plans";
import type { Industry } from "@/lib/types";

export interface NavItem {
  label: string;
  /** Label for clinics when it differs (e.g. "Patients"). */
  clinicLabel?: string;
  href: string;
  icon: LucideIcon;
  description: string;
  badge?: string;
  /** Plan feature that unlocks this page; omitted = always available. */
  feature?: FeatureKey;
}

export const NAV_ITEMS: NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard, description: "Reach, engagement, growth and AI insights" },
  { label: "Co-worker", href: "/coworker", icon: Briefcase, description: "Trends, products to stock, competitive moves and a weekly plan", badge: "AI", feature: "coworker" },
  { label: "AI Generator", href: "/generator", icon: Sparkles, description: "Branded posts, hooks, scripts and captions", badge: "AI", feature: "content" },
  { label: "Content Calendar", href: "/calendar", icon: CalendarDays, description: "Plan, drag, schedule and publish", feature: "content" },
  { label: "Customers", clinicLabel: "Patients", href: "/customers", icon: HeartHandshake, description: "Tips, reminders, prescriptions and your 24×7 assistant", feature: "customers" },
  { label: "Appointments", href: "/appointments", icon: CalendarClock, description: "Today's list, one-tap reminders, no-shows and follow-ups", feature: "appointments" },
  { label: "Stock & Margins", clinicLabel: "Pharmacy Stock", href: "/stock", icon: Package, description: "True margin per wholesaler, best supplier, reorder and expiry alerts", feature: "stock" },
  { label: "Content Ideas", href: "/ideas", icon: Lightbulb, description: "AI-recommended ideas ranked by opportunity", feature: "content" },
  { label: "Trends", href: "/trends", icon: TrendingUp, description: "Trend intelligence engine", feature: "content" },
  { label: "Analytics", href: "/analytics", icon: BarChart3, description: "Every post, filtered, sorted and explained", feature: "analytics" },
  { label: "Predict Performance", href: "/predict", icon: Gauge, description: "Score an idea before you post", feature: "predict" },
  { label: "Competitors", href: "/competitors", icon: Users, description: "Benchmark and content gap analysis", feature: "competitors" },
  { label: "AI Strategist", href: "/strategist", icon: Bot, description: "Chat with your content strategist", badge: "AI", feature: "strategist" },
  { label: "Brand Assets", href: "/assets", icon: Images, description: "Logo, photos and generated images", feature: "content" },
  { label: "Settings", href: "/settings", icon: Settings, description: "Workspace, plan and AI provider" },
];

export interface ResolvedNavItem extends NavItem {
  locked: boolean;
}

/** Navigation for a workspace: hides what its segment never gets, marks what its plan lacks. */
export function navFor(ws: { industry: Industry; plan?: string | null }): ResolvedNavItem[] {
  const clinic = segmentOf(ws.industry) === "clinic";
  return NAV_ITEMS.filter((n) => !n.feature || offeredTo(ws.industry, n.feature)).map((n) => ({
    ...n,
    label: clinic && n.clinicLabel ? n.clinicLabel : n.label,
    locked: Boolean(n.feature && !hasFeature(ws, n.feature)),
  }));
}
