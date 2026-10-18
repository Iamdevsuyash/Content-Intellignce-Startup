import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { BrandTheme } from "@/components/theme/brand-theme";
import { requireWorkspace } from "@/lib/auth/session";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale } from "@/lib/i18n/server";
import { getThemeMode } from "@/lib/theme/server";
import { themeColors, workspaceIdentity } from "@/lib/theme/identity";
import { isOnboarded } from "@/lib/workspace/details";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const ctx = await requireWorkspace({ allowDemo: true });
  // An owner who stopped partway through onboarding picks up where they left off.
  if (ctx.mode === "authenticated" && ctx.role === "OWNER" && ctx.workspace && !isOnboarded(ctx.workspace)) redirect("/onboarding");
  const [locale, mode] = await Promise.all([getLocale(), getThemeMode(ctx.workspace!.industry)]);
  const workspace = ctx.workspace!;

  return (
    <I18nProvider locale={locale}>
      <BrandTheme colors={themeColors(workspace)} mode={mode} />
      <AppShell
        workspace={workspace}
        identity={workspaceIdentity(workspace, locale)}
        mode={ctx.mode === "demo" ? "demo" : "workspace"}
        user={ctx.user}
        role={ctx.role}
        memberships={ctx.memberships}
      >
        {children}
      </AppShell>
    </I18nProvider>
  );
}
