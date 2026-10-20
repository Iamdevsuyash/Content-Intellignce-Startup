"use client";

import { useTransition } from "react";
import { setLocaleAction } from "@/lib/i18n/actions";
import { useT } from "@/lib/i18n/client";
import type { Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { OnboardingShell } from "./shell";

/** First screen: pick the interface language with two big buttons (a cookie, no account needed). */
export function LanguageStep({ locale }: { locale: Locale }) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const choose = (next: Locale) => startTransition(() => setLocaleAction(next));
  const options: { code: Locale; title: string; hint: string }[] = [
    { code: "hi", title: t("onboarding.language.hindi"), hint: t("onboarding.language.hindiHint") },
    { code: "en", title: t("onboarding.language.english"), hint: t("onboarding.language.englishHint") },
  ];
  return (
    <OnboardingShell title={t("onboarding.language.title")} subtitle={t("onboarding.language.subtitle")}>
      <div className="grid gap-3 sm:grid-cols-2">
        {options.map((o) => (
          <button
            key={o.code}
            type="button"
            disabled={pending}
            onClick={() => choose(o.code)}
            className={cn(
              "rounded-3xl border-[1.5px] p-6 text-left transition-colors hover:border-primary hover:bg-primary/5 disabled:opacity-60 sm:p-8",
              o.code === locale ? "border-primary/60 bg-primary/5" : "border-border",
            )}
          >
            <div className="text-2xl font-bold">{o.title}</div>
            <div className="mt-1 text-sm text-muted-foreground">{o.hint}</div>
          </button>
        ))}
      </div>
    </OnboardingShell>
  );
}
