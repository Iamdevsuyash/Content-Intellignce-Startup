"use client";

import { Loader2 } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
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

/** The Back button sits beside "Continue" inside each step's own form, so it submits this separate (empty) form by id. */
const BACK_FORM_ID = "onboarding-back";
const ShellContext = createContext({ canGoBack: false });

/** Frame shared by every onboarding screen: logo, progress, title, then the step in a soft card. */
export function OnboardingShell({ title, subtitle, progress, canGoBack = false, children }: ShellProps) {
  const t = useT();
  return (
    <ShellContext.Provider value={{ canGoBack }}>
      <div className="space-y-6">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
              <Logo className="size-9" /> Sitare
            </div>
            <div className="flex items-center gap-3">
              {progress && <span className="text-sm font-semibold text-primary">{t("onboarding.step", { n: progress.index, total: progress.total })}</span>}
              <LanguageSwitcher className="h-9 rounded-full px-3.5" />
            </div>
          </div>
          {progress && (
            <div className="flex gap-2" role="progressbar" aria-valuemin={1} aria-valuemax={progress.total} aria-valuenow={progress.index}>
              {Array.from({ length: progress.total }, (_, i) => (
                <span key={i} className={i < progress.index ? "h-2 flex-1 rounded-full bg-primary transition-colors" : "h-2 flex-1 rounded-full bg-border transition-colors"} />
              ))}
            </div>
          )}
        </div>

        <div className="space-y-7 rounded-[32px] border border-border/70 bg-card p-6 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_16px_40px_-12px_rgb(0_0_0/0.14)] sm:p-9">
          <div className="space-y-2">
            <h1 className="text-[28px] font-semibold leading-tight tracking-tight sm:text-[34px]">{title}</h1>
            <div className="text-base leading-relaxed text-muted-foreground">{subtitle}</div>
          </div>
          {children}
        </div>
        {canGoBack && <form id={BACK_FORM_ID} action={backAction} />}
      </div>
    </ShellContext.Provider>
  );
}

/** The form footer: error (if any), Back (when there is a step before) and the main button. */
export function StepFooter({ error, pending, label }: { error?: string; pending: boolean; label?: string }) {
  const t = useT();
  const { canGoBack } = useContext(ShellContext);
  return (
    <div className="space-y-3 pt-2">
      <FieldError message={error} />
      <div className="flex items-center gap-3">
        {canGoBack && (
          <Button type="submit" form={BACK_FORM_ID} variant="outline" className="h-14 rounded-full px-7 text-base font-semibold">
            {t("common.back")}
          </Button>
        )}
        <Button type="submit" disabled={pending} className="h-14 flex-1 gap-2 rounded-full text-base font-semibold shadow-lg shadow-primary/25">
          {pending && <Loader2 className="size-4 animate-spin" />}
          {pending ? t("common.saving") : (label ?? t("common.continue"))}
        </Button>
      </div>
    </div>
  );
}
