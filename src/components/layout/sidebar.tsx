"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { ChevronsLeft, ChevronsRight, Lock, MapPin } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { BusinessMark } from "@/components/theme/business-mark";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { HOME_PATH } from "@/lib/features";
import { useT } from "@/lib/i18n/client";
import { navFor } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import type { Workspace, WorkspaceRole } from "@/lib/types";
import { useIdentity, useNavLabel } from "./identity-context";

interface SidebarProps {
  workspace: Pick<Workspace, "industry" | "plan">;
  role?: WorkspaceRole | null;
  collapsed: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
  className?: string;
}

export function Sidebar({ workspace, role, collapsed, onToggle, onNavigate, className }: SidebarProps) {
  const pathname = usePathname();
  const t = useT();
  const identity = useIdentity();
  const navLabel = useNavLabel();
  return (
    <aside
      className={cn(
        "flex h-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200",
        collapsed ? "w-[76px]" : "w-[272px]",
        className,
      )}
    >
      <div className={cn("flex h-[76px] items-center px-5", collapsed && "justify-center px-0")}>
        <Link href={HOME_PATH} className="flex min-w-0 items-center gap-2.5" onClick={onNavigate} title={identity.name}>
          <BusinessMark name={identity.name} initials={identity.initials} logoAssetId={identity.logoAssetId} size={44} />
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[15px] font-semibold tracking-tight">{identity.name}</div>
              <div className="truncate text-[13px] text-muted-foreground">{identity.kind}</div>
            </div>
          )}
        </Link>
      </div>

      <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3 scrollbar-thin">
        {navFor(workspace).map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          const Icon = item.icon;
          const link = (
            <Link
              key={item.href}
              href={item.locked ? `/plan?feature=${item.plan}` : item.href}
              onClick={onNavigate}
              className={cn(
                "group relative flex min-h-12 items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-[15px] font-medium text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
                active && "font-semibold text-sidebar-accent-foreground",
                item.locked && "opacity-55",
                collapsed && "justify-center px-0",
              )}
            >
              {active && (
                <motion.span
                  layoutId="sidebar-active"
                  className="absolute inset-0 rounded-2xl bg-sidebar-accent"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                />
              )}
              <Icon className={cn("relative z-10 size-[22px] shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-sidebar-foreground")} />
              {!collapsed && (
                <span className="relative z-10 flex flex-1 items-center justify-between">
                  {navLabel(item.key)}
                  {item.locked ? (
                    <Lock className="size-3 text-muted-foreground" aria-label="Upgrade to unlock" />
                  ) : item.badge && (
                    <span className="rounded-sm bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">{item.badge}</span>
                  )}
                </span>
              )}
            </Link>
          );
          if (!collapsed) return link;
          return (
            <Tooltip key={item.href}>
              <TooltipTrigger asChild>{link}</TooltipTrigger>
              <TooltipContent side="right">{navLabel(item.key)}</TooltipContent>
            </Tooltip>
          );
        })}
      </nav>

      <div className="p-3">
        {!collapsed && (
          <div className="mb-2 space-y-2 rounded-2xl bg-muted/70 p-4">
            {identity.place && (
              <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                <MapPin className="size-3.5 shrink-0" />
                <span className="truncate">{identity.place}</span>
                {role && <span className="ml-auto rounded bg-primary/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-primary">{role}</span>}
              </div>
            )}
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Logo className="size-4 rounded" /> {t("workspace.poweredBy")}
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onToggle}
          className="hidden w-full items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground lg:flex"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>
    </aside>
  );
}
