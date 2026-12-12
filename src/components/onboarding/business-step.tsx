"use client";

import { useActionState, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { businessAction, type StepState } from "@/app/onboarding/actions";
import { useT } from "@/lib/i18n/client";
import { INDUSTRIES, type Industry } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ChoiceCard, SectionLabel } from "./fields";
import { OnboardingShell, StepFooter } from "./shell";

/** Industries with their own pack first: those are the ones Sitare knows best. */
const ORDER: Industry[] = ["healthcare-skin", "healthcare-physician", "healthcare-dental", "healthcare-physio", "healthcare-homeopathy", "healthcare-ayurveda", "healthcare-clinic", "beauty", "fitness", "education", "restaurant", "real-estate", "ecommerce", "finance", "personal-brand"];

export interface BusinessDefaults {
  industry: Industry | null;
  name: string;
  city: string;
  locality: string;
}

export function BusinessStep({ defaults, progress, canGoBack }: { defaults: BusinessDefaults; progress: { index: number; total: number }; canGoBack: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState<StepState, FormData>(businessAction, {});
  const [industry, setIndustry] = useState<Industry | null>(defaults.industry);
  const known = new Set(INDUSTRIES.map((i) => i.value));
  const kinds = ORDER.filter((i) => known.has(i));

  return (
    <OnboardingShell title={t("onboarding.business.title")} subtitle={t("onboarding.business.subtitle")} progress={progress} canGoBack={canGoBack}>
      <form action={action} className="space-y-6">
        <div className="space-y-3">
          <SectionLabel>{t("onboarding.business.kind")}</SectionLabel>
          <div className="grid grid-cols-2 gap-3" role="radiogroup">
            {kinds.map((value) => (
              <ChoiceCard key={value} name="industry" value={value} checked={industry === value} onChange={() => setIndustry(value)} className="min-h-14 items-center justify-center rounded-3xl px-4 py-4 text-center">
                <span className={cn("text-[15px]", industry === value && "font-semibold text-primary")}>{t(`industries.${value}`)}</span>
              </ChoiceCard>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="name" className="text-[15px] font-semibold">{t("onboarding.business.name")}</Label>
          <Input id="name" name="name" defaultValue={defaults.name} placeholder={t("onboarding.business.namePlaceholder")} maxLength={120} required className="h-12 px-5 text-base" autoComplete="organization" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="city" className="text-[15px] font-semibold">{t("onboarding.business.city")}</Label>
            <Input id="city" name="city" defaultValue={defaults.city} placeholder={t("onboarding.business.cityPlaceholder")} maxLength={100} required className="h-12 px-5 text-base" autoComplete="address-level2" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="locality" className="text-[15px] font-semibold">
              {t("onboarding.business.locality")} <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
            </Label>
            <Input id="locality" name="locality" defaultValue={defaults.locality} placeholder={t("onboarding.business.localityPlaceholder")} maxLength={100} className="h-12 px-5 text-base" />
          </div>
        </div>
        <StepFooter error={state.error ? t(state.error) : undefined} pending={pending} />
      </form>
    </OnboardingShell>
  );
}
