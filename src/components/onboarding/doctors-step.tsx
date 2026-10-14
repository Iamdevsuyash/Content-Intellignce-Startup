"use client";

import { useActionState } from "react";
import { doctorsAction, type StepState } from "@/app/onboarding/actions";
import { useT } from "@/lib/i18n/client";
import { ComplianceFields, DoctorRows, type DoctorDefault } from "./details-fields";
import { OnboardingShell, StepFooter } from "./shell";

export interface DoctorDefaults {
  doctors: DoctorDefault[];
  aiMark: boolean;
  doctorFooter: boolean;
}

export function DoctorsStep({ defaults, progress }: { defaults: DoctorDefaults; progress: { index: number; total: number } }) {
  const t = useT();
  const [state, action, pending] = useActionState<StepState, FormData>(doctorsAction, {});
  return (
    <OnboardingShell title={t("onboarding.doctors.title")} subtitle={t("onboarding.doctors.subtitle")} progress={progress} canGoBack>
      <form action={action} className="space-y-6">
        <DoctorRows defaults={defaults.doctors} />
        <ComplianceFields aiMark={defaults.aiMark} doctorFooter={defaults.doctorFooter} />
        <StepFooter error={state.error ? t(state.error) : undefined} pending={pending} />
      </form>
    </OnboardingShell>
  );
}
