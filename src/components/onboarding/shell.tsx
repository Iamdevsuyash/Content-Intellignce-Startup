"use client";

import { ArrowLeft, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Logo } from "@/components/shared/logo";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { useT } from "@/lib/i18n/client";
import { backAction } from "@/app/onboarding/actions";
import { FieldError } from "./fields";

interface ShellProps {
  title: string;
  subtitle: ReactNode;
  /** Position among the steps this business goes through (1-based) and how many there are; omitted on the first screens. */
  progress?: { index: number; total: number };
  canGoBack?: boolean;
  children: ReactNode;
}

/** Frame shared by every onboarding screen: progress, back, title. */
export function OnboardingShell({ title, subtitle, progress, canGoBack, children }: ShellProps) {
  const t = useT();
  return (
    <Card className="border-border/60 shadow-xl">
      <CardHeader className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Logo className="size-7" /> NexoraLabsAI
          </div>
          <LanguageSwitcher />
        </div>
        {progress && (
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">{t("onboarding.step", { n: progress.index, total: progress.total })}</div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={1} aria-valuemax={progress.total} aria-valuenow={progress.index}>
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(progress.index / progress.total) * 100}%` }} />
            </div>
          </div>
        )}
        <div className="space-y-1">
          <CardTitle className="text-2xl font-bold leading-snug">{title}</CardTitle>
          <CardDescription className="text-[15px] leading-relaxed">{subtitle}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {canGoBack && (
          <form action={backAction}>
            <Button type="submit" variant="ghost" className="-ml-2 h-9 gap-1.5 text-muted-foreground">
              <ArrowLeft className="size-4" /> {t("common.back")}
            </Button>
          </form>
        )}
        {children}
      </CardContent>
    </Card>
  );
}

/** The form footer: error (if any) and the main button. */
export function StepFooter({ error, pending, label }: { error?: string; pending: boolean; label?: string }) {
  const t = useT();
  return (
    <div className="space-y-3 pt-2">
      <FieldError message={error} />
      <Button type="submit" disabled={pending} className="h-12 w-full gap-2 text-base">
        {pending && <Loader2 className="size-4 animate-spin" />}
        {pending ? t("common.saving") : (label ?? t("common.continue"))}
      </Button>
    </div>
  );
}
