import {
  Images,
  LayoutDashboard,
  Lightbulb,
  Settings,
  Sparkles,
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
  { label: "Content Ideas", href: "/ideas", icon: Lightbulb, description: "AI-recommended ideas ranked by opportunity" },
  { label: "AI Generator", href: "/generator", icon: Sparkles, description: "Hooks, scripts, captions and hashtags", badge: "AI" },
  { label: "Brand Assets", href: "/assets", icon: Images, description: "Logo, photos and generated images" },
  { label: "Settings", href: "/settings", icon: Settings, description: "Workspace and AI provider" },
];
