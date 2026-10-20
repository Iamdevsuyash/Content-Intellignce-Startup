"use client";

import { useState, type ReactNode } from "react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useLocalStorage } from "@/hooks/use-local-storage";
import type { WorkspaceIdentity } from "@/lib/theme/identity";
import type { User, Workspace, WorkspaceRole } from "@/lib/types";
import { IdentityProvider } from "./identity-context";
import { MobileNav } from "./mobile-nav";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

interface AppShellProps {
  workspace: Workspace;
  identity: WorkspaceIdentity;
  mode: "demo" | "workspace";
  user?: User | null;
  role?: WorkspaceRole | null;
  memberships?: Array<{ role: WorkspaceRole; workspace: Workspace }>;
  children: ReactNode;
}

const COLLAPSE_KEY = "sitare.sidebar.collapsed";

export function AppShell({ workspace, identity, mode, user, role, memberships = [], children }: AppShellProps) {
  const [collapsed, setCollapsed] = useLocalStorage<boolean>(COLLAPSE_KEY, false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggle = () => setCollapsed((c) => !c);

  return (
    <IdentityProvider identity={identity}>
      <div className="flex h-dvh w-full overflow-hidden bg-background">
        <div className="hidden lg:block">
          <Sidebar workspace={workspace} role={role} collapsed={collapsed} onToggle={toggle} />
        </div>
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-64 p-0" showCloseButton={false}>
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <Sidebar workspace={workspace} role={role} collapsed={false} onToggle={toggle} onNavigate={() => setMobileOpen(false)} className="w-full" />
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar
            workspace={workspace}
            mode={mode}
            user={user}
            role={role}
            memberships={memberships}
            onOpenMobileNav={() => setMobileOpen(true)}
          />
          <main className="flex-1 overflow-y-auto scrollbar-thin">
            <div className="mx-auto w-full max-w-[1440px] px-4 pb-24 pt-2 md:px-8 lg:px-10 lg:pb-10">{children}</div>
          </main>
        </div>
        <MobileNav />
      </div>
    </IdentityProvider>
  );
}
