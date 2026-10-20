"use client";

import Link from "next/link";
import { CheckCircle2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { OnboardingShell } from "./shell";

export interface FinishSummary {
  name: string;
  kind: string;
  place: string;
  services: string[];
  contact: string;
  doctors: string[];
  language: string;
  /** A first topic to offer (in season, or the pack's first post type). */
  firstTopic: string;
  homePath: string;
}

export function FinishStep({ summary }: { summary: FinishSummary }) {
  const t = useT();
  const rows: [string, string][] = [
    [t("onboarding.finish.summaryKind"), summary.kind],
    [t("onboarding.finish.summaryPlace"), summary.place],
    [t("onboarding.finish.summaryServices"), summary.services.join(", ")],
    [t("onboarding.finish.summaryContact"), summary.contact],
    ...(summary.doctors.length ? ([[t("onboarding.finish.summaryDoctors"), summary.doctors.join(", ")]] as [string, string][]) : []),
    [t("onboarding.finish.summaryLanguage"), summary.language],
  ].filter((r): r is [string, string] => Boolean(r[1]));

  return (
    <OnboardingShell title={t("onboarding.finish.title")} subtitle={t("onboarding.finish.subtitle", { name: summary.name })}>
      <dl className="divide-y divide-border rounded-2xl border border-border">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-3 px-5 py-4 text-[15px]">
            <dt className="flex w-28 shrink-0 items-center gap-1.5 text-muted-foreground">
              <CheckCircle2 className="size-4 text-primary" /> {label}
            </dt>
            <dd className="min-w-0 flex-1 break-words font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="space-y-3">
        <Button asChild className="h-14 w-full gap-2 text-base font-semibold shadow-lg shadow-primary/25">
          <Link href={`${summary.homePath}?topic=${encodeURIComponent(summary.firstTopic)}`}>
            <Sparkles className="size-4" /> {t("onboarding.finish.makeFirst")}
          </Link>
        </Button>
        <Button asChild variant="ghost" className="h-11 w-full text-muted-foreground">
          <Link href="/settings">{t("onboarding.finish.editLater")}</Link>
        </Button>
        {summary.firstTopic && (
          <p className="text-center text-[13px] text-muted-foreground">
            {t("onboarding.finish.firstTopic")}: {summary.firstTopic}
          </p>
        )}
      </div>
    </OnboardingShell>
  );
}
