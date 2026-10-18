import {
  BarChart3,
  Bot,
  CalendarDays,
  Gauge,
  Images,
  LayoutDashboard,
  HeartHandshake,
  Lightbulb,
  MessageCircle,
  Settings,
  Sparkles,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { FEATURES, type FeatureKey } from "@/lib/features";
import type { NavKey } from "@/lib/nav-keys";

export interface NavItem {
  key: NavKey;
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
  badge?: string;
  /** Optional module this page belongs to; hidden while its flag is off. */
  feature?: FeatureKey;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { key: "dashboard", label: "Overview", href: "/dashboard", icon: LayoutDashboard, description: "Reach, engagement, growth and AI insights", feature: "dashboard" },
  { key: "analytics", label: "Analytics", href: "/analytics", icon: BarChart3, description: "Every post, filtered, sorted and explained", feature: "analytics" },
  { key: "ideas", label: "Content Ideas", href: "/ideas", icon: Lightbulb, description: "AI-recommended ideas ranked by opportunity" },
  { key: "trends", label: "Trends", href: "/trends", icon: TrendingUp, description: "Trend intelligence engine", feature: "trends" },
  { key: "predict", label: "Predict Performance", href: "/predict", icon: Gauge, description: "Score an idea before you post", feature: "predict" },
  { key: "competitors", label: "Competitors", href: "/competitors", icon: Users, description: "Benchmark and content gap analysis", feature: "competitors" },
  { key: "calendar", label: "Content Calendar", href: "/calendar", icon: CalendarDays, description: "Plan, drag, schedule and publish", feature: "calendar" },
  { key: "generator", label: "Create Post", href: "/generator", icon: Sparkles, description: "Branded posts, short videos, captions and reel scripts", badge: "AI" },
  { key: "strategist", label: "AI Strategist", href: "/strategist", icon: Bot, description: "Chat with your content strategist", badge: "AI", feature: "strategist" },
  { key: "retention", label: "Patient Follow-ups", href: "/retention", icon: HeartHandshake, description: "Reminders and recalls to send on WhatsApp", feature: "retention" },
  { key: "whatsapp", label: "WhatsApp Campaigns", href: "/whatsapp", icon: MessageCircle, description: "Send offers and updates to opted-in customers", feature: "whatsappMarketing" },
  { key: "assets", label: "Brand Assets", href: "/assets", icon: Images, description: "Logo, photos and generated images" },
  { key: "settings", label: "Settings", href: "/settings", icon: Settings, description: "Workspace and AI provider" },
];

export const NAV_ITEMS = ALL_NAV_ITEMS.filter((item) => !item.feature || FEATURES[item.feature]);

export { navMessageKeys, type NavKey } from "@/lib/nav-keys";
