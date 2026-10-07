import {
  BarChart3,
  Bot,
  CalendarDays,
  Gauge,
  Images,
  LayoutDashboard,
  Lightbulb,
  Settings,
  Sparkles,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { FEATURES, type FeatureKey } from "@/lib/features";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
  badge?: string;
  /** Optional module this page belongs to; hidden while its flag is off. */
  feature?: FeatureKey;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard, description: "Reach, engagement, growth and AI insights", feature: "dashboard" },
  { label: "Analytics", href: "/analytics", icon: BarChart3, description: "Every post, filtered, sorted and explained", feature: "analytics" },
  { label: "Content Ideas", href: "/ideas", icon: Lightbulb, description: "AI-recommended ideas ranked by opportunity" },
  { label: "Trends", href: "/trends", icon: TrendingUp, description: "Trend intelligence engine", feature: "trends" },
  { label: "Predict Performance", href: "/predict", icon: Gauge, description: "Score an idea before you post", feature: "predict" },
  { label: "Competitors", href: "/competitors", icon: Users, description: "Benchmark and content gap analysis", feature: "competitors" },
  { label: "Content Calendar", href: "/calendar", icon: CalendarDays, description: "Plan, drag, schedule and publish", feature: "calendar" },
  { label: "Create Post", href: "/generator", icon: Sparkles, description: "Branded posts, short videos, captions and reel scripts", badge: "AI" },
  { label: "AI Strategist", href: "/strategist", icon: Bot, description: "Chat with your content strategist", badge: "AI", feature: "strategist" },
  { label: "Brand Assets", href: "/assets", icon: Images, description: "Logo, photos and generated images" },
  { label: "Settings", href: "/settings", icon: Settings, description: "Workspace and AI provider" },
];

export const NAV_ITEMS = ALL_NAV_ITEMS.filter((item) => !item.feature || FEATURES[item.feature]);
