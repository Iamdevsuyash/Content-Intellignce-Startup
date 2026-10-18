"use client";

import { useActionState, useMemo, useState } from "react";
import { offeringAction, type StepState } from "@/app/onboarding/actions";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n/client";
import { suggestRelated, type OfferingChoices, type OfferingField } from "@/lib/onboarding/suggest";
import { AdditionalDetails, ChipPicker, SectionLabel, SuggestionRow } from "./fields";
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
  usp: string;
}

export function OfferingStep({ options, related, defaults, progress }: { options: OfferingOptions; related: string[][]; defaults: OfferingDefaults; progress: { index: number; total: number } }) {
  const t = useT();
  const [state, action, pending] = useActionState<StepState, FormData>(offeringAction, {});
  const [picked, setPicked] = useState<OfferingChoices>({ specialties: defaults.specialties, services: defaults.services, audiences: defaults.audience, goals: defaults.goals });
  // Each pick re-ranks what is offered next: options that share a group with more of the picks come first.
  const suggestions = useMemo(() => suggestRelated(related, options, picked), [related, options, picked]);
  const setField = (field: OfferingField) => (next: string[]) => setPicked((p) => ({ ...p, [field]: next }));
  const addTo = (field: OfferingField) => (value: string) => setPicked((p) => (p[field].includes(value) ? p : { ...p, [field]: [...p[field], value] }));
  return (
    <OnboardingShell title={t("onboarding.offering.title")} subtitle={t("onboarding.offering.subtitle")} progress={progress} canGoBack>
      <form action={action} className="space-y-8">
        {options.specialties.length > 0 && (
          <div className="space-y-3">
            <SectionLabel>{t("onboarding.offering.specialties")}</SectionLabel>
            <ChipPicker name="specialties" options={options.specialties} selected={picked.specialties} onSelectedChange={setField("specialties")} />
            <SuggestionRow items={suggestions.specialties} onPick={addTo("specialties")} />
          </div>
        )}
        <div className="space-y-3">
          <SectionLabel>{t("onboarding.offering.services")}</SectionLabel>
          <ChipPicker name="services" options={options.services} selected={picked.services} onSelectedChange={setField("services")} />
          <SuggestionRow items={suggestions.services} onPick={addTo("services")} />
        </div>
        <div className="space-y-3">
          <SectionLabel>{t("onboarding.offering.audience")}</SectionLabel>
          <ChipPicker name="audience" options={options.audiences} selected={picked.audiences} onSelectedChange={setField("audiences")} />
          <SuggestionRow items={suggestions.audiences} onPick={addTo("audiences")} />
        </div>
        <div className="space-y-3">
          <SectionLabel>{t("onboarding.offering.goals")}</SectionLabel>
          <ChipPicker name="goals" options={options.goals} selected={picked.goals} onSelectedChange={setField("goals")} allowCustom={false} />
          <SuggestionRow items={suggestions.goals} onPick={addTo("goals")} />
        </div>
        <AdditionalDetails>
          <div className="space-y-2">
            <Label htmlFor="usp" className="text-[15px] font-semibold">{t("onboarding.offering.usp")}</Label>
            <Textarea id="usp" name="usp" defaultValue={defaults.usp} placeholder={t("onboarding.offering.uspPlaceholder")} maxLength={500} rows={3} className="min-h-24 rounded-2xl px-4 py-3 text-base" />
          </div>
        </AdditionalDetails>
        <StepFooter error={state.error ? t(state.error) : undefined} pending={pending} />
      </form>
    </OnboardingShell>
  );
}
