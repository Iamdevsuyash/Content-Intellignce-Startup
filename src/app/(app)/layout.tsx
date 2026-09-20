import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { requireWorkspace } from "@/lib/auth/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const ctx = await requireWorkspace({ allowDemo: true });

  return (
    <AppShell
      workspace={ctx.workspace!}
      mode={ctx.mode === "demo" ? "demo" : "workspace"}
      user={ctx.user}
      role={ctx.role}
      memberships={ctx.memberships}
    >
      {children}
    </AppShell>
  );
}
