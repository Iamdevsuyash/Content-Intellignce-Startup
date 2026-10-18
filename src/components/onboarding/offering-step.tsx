"use client";

import { useActionState } from "react";
import { offeringAction, type StepState } from "@/app/onboarding/actions";
import { useT } from "@/lib/i18n/client";
import { ChipPicker, SectionLabel } from "./fields";
import { OnboardingShell, StepFooter } from "./shell";

/** Suggestions from the vertical pack, already in the interface language. */
export interface OfferingOptions {
  specialties: string[];
  services: string[];
  audiences: string[];
  goals: string[];
}

export interface OfferingDefaults {
  specialties: string[];
  services: string[];
  audience: string[];
  goals: string[];
}

export function OfferingStep({ options, defaults, progress }: { options: OfferingOptions; defaults: OfferingDefaults; progress: { index: number; total: number } }) {
  const t = useT();
  const [state, action, pending] = useActionState<StepState, FormData>(offeringAction, {});
  return (
    <OnboardingShell title={t("onboarding.offering.title")} subtitle={t("onboarding.offering.subtitle")} progress={progress} canGoBack>
      <form action={action} className="space-y-7">
        {options.specialties.length > 0 && (
          <div className="space-y-3">
            <SectionLabel>{t("onboarding.offering.specialties")}</SectionLabel>
            <ChipPicker name="specialties" options={options.specialties} defaultSelected={defaults.specialties} />
          </div>
        )}
        <div className="space-y-3">
          <SectionLabel>{t("onboarding.offering.services")}</SectionLabel>
          <ChipPicker name="services" options={options.services} defaultSelected={defaults.services} />
        </div>
        <div className="space-y-3">
          <SectionLabel>{t("onboarding.offering.audience")}</SectionLabel>
          <ChipPicker name="audience" options={options.audiences} defaultSelected={defaults.audience} />
        </div>
        <div className="space-y-3">
          <SectionLabel>{t("onboarding.offering.goals")}</SectionLabel>
          <ChipPicker name="goals" options={options.goals} defaultSelected={defaults.goals} allowCustom={false} />
        </div>
        <StepFooter error={state.error ? t(state.error) : undefined} pending={pending} />
      </form>
    </OnboardingShell>
  );
}
