import {
  BarChart3,
  Bot,
  Briefcase,
  HeartHandshake,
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

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
  badge?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard, description: "Reach, engagement, growth and AI insights" },
  { label: "Co-worker", href: "/coworker", icon: Briefcase, description: "Trends, products to stock, competitive moves and a weekly plan", badge: "AI" },
  { label: "Analytics", href: "/analytics", icon: BarChart3, description: "Every post, filtered, sorted and explained" },
  { label: "Content Ideas", href: "/ideas", icon: Lightbulb, description: "AI-recommended ideas ranked by opportunity" },
  { label: "Trends", href: "/trends", icon: TrendingUp, description: "Trend intelligence engine" },
  { label: "Predict Performance", href: "/predict", icon: Gauge, description: "Score an idea before you post" },
  { label: "Competitors", href: "/competitors", icon: Users, description: "Benchmark and content gap analysis" },
  { label: "Content Calendar", href: "/calendar", icon: CalendarDays, description: "Plan, drag, schedule and publish" },
  { label: "AI Generator", href: "/generator", icon: Sparkles, description: "Hooks, scripts, captions and hashtags", badge: "AI" },
  { label: "AI Strategist", href: "/strategist", icon: Bot, description: "Chat with your content strategist", badge: "AI" },
  { label: "Customers", href: "/customers", icon: HeartHandshake, description: "Send tips, reminders and prescriptions; your customer assistant" },
  { label: "Brand Assets", href: "/assets", icon: Images, description: "Logo, photos and generated images" },
  { label: "Settings", href: "/settings", icon: Settings, description: "Workspace and AI provider" },
];
