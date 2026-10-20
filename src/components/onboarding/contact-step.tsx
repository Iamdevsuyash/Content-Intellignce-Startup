"use client";

import { useActionState, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { contactAction, type StepState } from "@/app/onboarding/actions";
import { useT } from "@/lib/i18n/client";
import type { OpeningHours } from "@/lib/types";
import { HoursEditor } from "./details-fields";
import { OnboardingShell, StepFooter } from "./shell";

export interface ContactDefaults {
  phone: string;
  whatsapp: string;
  addressLine: string;
  pincode: string;
  mapsUrl: string;
  hours: OpeningHours[];
}

export function ContactStep({ defaults, progress }: { defaults: ContactDefaults; progress: { index: number; total: number } }) {
  const t = useT();
  const [state, action, pending] = useActionState<StepState, FormData>(contactAction, {});
  const [phone, setPhone] = useState(defaults.phone);
  const [sameAsPhone, setSameAsPhone] = useState(!defaults.whatsapp || defaults.whatsapp === defaults.phone);
  const [whatsapp, setWhatsapp] = useState(defaults.whatsapp);

  return (
    <OnboardingShell title={t("onboarding.contact.title")} subtitle={t("onboarding.contact.subtitle")} progress={progress} canGoBack>
      <form action={action} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="phone" className="text-sm font-semibold">{t("onboarding.contact.phone")}</Label>
            <Input id="phone" name="phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("onboarding.contact.phonePlaceholder")} inputMode="tel" autoComplete="tel" maxLength={20} className="h-11 text-base" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="whatsapp" className="text-sm font-semibold">{t("onboarding.contact.whatsapp")}</Label>
            <Input id="whatsapp" name="whatsapp" value={sameAsPhone ? phone : whatsapp} onChange={(e) => setWhatsapp(e.target.value)} readOnly={sameAsPhone} inputMode="tel" maxLength={20} className="h-11 text-base" />
            <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" checked={sameAsPhone} onChange={(e) => setSameAsPhone(e.target.checked)} className="size-5 accent-[var(--primary)]" />
              {t("onboarding.contact.sameAsPhone")}
            </label>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="addressLine" className="text-sm font-semibold">
            {t("onboarding.contact.address")} <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
          </Label>
          <Input id="addressLine" name="addressLine" defaultValue={defaults.addressLine} placeholder={t("onboarding.contact.addressPlaceholder")} maxLength={200} className="h-11 text-base" autoComplete="street-address" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="pincode" className="text-sm font-semibold">
              {t("onboarding.contact.pincode")} <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
            </Label>
            <Input id="pincode" name="pincode" defaultValue={defaults.pincode} inputMode="numeric" maxLength={6} className="h-11 text-base" autoComplete="postal-code" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="mapsUrl" className="text-sm font-semibold">
              {t("onboarding.contact.maps")} <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
            </Label>
            <Input id="mapsUrl" name="mapsUrl" defaultValue={defaults.mapsUrl} inputMode="url" placeholder="https://maps.app.goo.gl/…" maxLength={400} className="h-11 text-base" />
          </div>
        </div>

        <HoursEditor defaultHours={defaults.hours} />

        <StepFooter error={state.error ? t(state.error) : undefined} pending={pending} />
      </form>
    </OnboardingShell>
  );
}
