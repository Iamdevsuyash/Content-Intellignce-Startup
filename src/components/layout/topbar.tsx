"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Check, LogOut, Menu, Plus, Search, Sparkles, User as UserIcon } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FEATURES } from "@/lib/features";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { BusinessMark } from "@/components/theme/business-mark";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useT } from "@/lib/i18n/client";
import { NAV_ITEMS, navMessageKeys } from "@/lib/navigation";
import { useIdentity, useNavLabel } from "./identity-context";
import type { User, Workspace, WorkspaceRole } from "@/lib/types";
import { signOutAction, switchWorkspaceAction } from "@/lib/auth/actions";
import { CommandPalette } from "./command-palette";
import { useState, useTransition } from "react";

interface TopbarProps {
  workspace: Workspace;
  mode: "demo" | "workspace";
  user?: User | null;
  role?: WorkspaceRole | null;
  memberships?: Array<{ role: WorkspaceRole; workspace: Workspace }>;
  onOpenMobileNav: () => void;
}

export function Topbar({ workspace, mode, user, role, memberships = [], onOpenMobileNav }: TopbarProps) {
  const t = useT();
  const identity = useIdentity();
  const navLabel = useNavLabel();
  const pathname = usePathname();
  const current = NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(i.href + "/"));
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleSwitch = (wsId: string) => {
    startTransition(async () => {
      await switchWorkspaceAction(wsId);
    });
  };

  return (
    <header className="sticky top-0 z-30 flex h-[76px] items-center gap-3 bg-background/85 px-4 backdrop-blur-md md:px-8 lg:px-10">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onOpenMobileNav} aria-label={t("workspace.openMenu")}>
        <Menu className="size-5" />
      </Button>
      <BusinessMark name={identity.name} initials={identity.initials} logoAssetId={identity.logoAssetId} size={32} className="lg:hidden" />

      <div className="min-w-0 flex-1 lg:sr-only">
        <div className="flex items-center gap-2">
          <h1 className="truncate text-[15px] font-semibold tracking-tight">{current ? navLabel(current.key) : identity.name}</h1>
          {mode === "demo" ? (
            <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-[10.5px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
              <span className="sm:hidden">Demo</span>
              <span className="hidden sm:inline">Demo mode (read-only)</span>
            </Badge>
          ) : role ? (
            <Badge variant="outline" className="hidden border-primary/40 bg-primary/10 text-[10.5px] sm:inline-flex font-semibold uppercase tracking-wide text-primary">
              {role}
            </Badge>
          ) : null}
        </div>
        <p className="hidden truncate text-xs text-muted-foreground md:block">{current ? t(navMessageKeys(current.key).description) : null}</p>
      </div>

      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="hidden h-12 w-[420px] max-w-full items-center gap-3 rounded-full border border-border bg-card px-5 text-[15px] text-muted-foreground transition-colors hover:bg-accent md:flex lg:order-first lg:mr-auto"
      >
        <Search className="size-5" />
        <span className="flex-1 text-left">Search pages, posts, trends…</span>
        <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">⌘K</kbd>
      </button>
      <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setPaletteOpen(true)} aria-label="Search">
        <Search className="size-5" />
      </Button>

      {mode === "demo" ? (
        <Button asChild size="sm" className="hidden h-11 gap-1.5 rounded-full px-5 text-sm sm:inline-flex">
          <Link href="/login">
            <Sparkles className="size-4" />
            Sign In to Save
          </Link>
        </Button>
      ) : FEATURES.strategist ? (
        <Button asChild size="sm" className="hidden h-11 gap-1.5 rounded-full px-5 text-sm sm:inline-flex">
          <Link href="/strategist">
            <Sparkles className="size-4" />
            Ask Strategist
          </Link>
        </Button>
      ) : null}

      <LanguageSwitcher className="hidden h-11 rounded-full bg-card px-4 text-sm text-foreground sm:inline-flex" />
      <ThemeToggle className="size-11 rounded-full border border-border bg-card" />

      <Button variant="ghost" size="icon" aria-label="Notifications" className="relative size-11 rounded-full border border-border bg-card">
        <Bell className="size-5" />
        <span className="absolute right-3 top-3 size-2 rounded-full bg-primary" />
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="rounded-full outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring" aria-label="Account menu">
            <Avatar className="size-11 border border-border">
              <AvatarFallback className="bg-accent text-sm font-semibold text-accent-foreground">
                {user?.fullName
                  ? user.fullName
                      .split(" ")
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join("")
                  : workspace.name
                      .split(" ")
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join("")}
              </AvatarFallback>
            </Avatar>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>
            <div className="text-sm font-medium">{user?.fullName || workspace.name}</div>
            <div className="text-[13px] font-normal text-muted-foreground">{user?.email || workspace.handle}</div>
          </DropdownMenuLabel>

          {memberships.length > 1 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Workspaces
              </DropdownMenuLabel>
              <DropdownMenuGroup>
                {memberships.map((m) => (
                  <DropdownMenuItem
                    key={m.workspace.id}
                    onClick={() => handleSwitch(m.workspace.id)}
                    className="flex items-center justify-between text-sm"
                    disabled={isPending}
                  >
                    <div className="min-w-0 flex-1 truncate font-medium">{m.workspace.name}</div>
                    {m.workspace.id === workspace.id && <Check className="ml-2 size-3.5 text-primary" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </>
          )}

          {user && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/onboarding" className="flex items-center gap-2 text-sm">
                  <Plus className="size-3.5" />
                  Create another workspace
                </Link>
              </DropdownMenuItem>
            </>
          )}

          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/settings">Workspace settings</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/settings#ai">AI provider</Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/">Back to website</Link>
          </DropdownMenuItem>

          {user ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={async () => {
                  await signOutAction();
                }}
                className="text-destructive focus:bg-destructive/10 focus:text-destructive cursor-pointer"
              >
                <LogOut className="mr-2 size-4" />
                Sign out
              </DropdownMenuItem>
            </>
          ) : (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/login" className="font-semibold text-primary">
                  <UserIcon className="mr-2 size-4" />
                  Sign in
                </Link>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </header>
  );
}
