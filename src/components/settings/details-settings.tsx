"use client";

import { Lock, Save } from "lucide-react";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { ComplianceFields, DoctorRows, HoursEditor } from "@/components/onboarding/details-fields";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { updateBusinessDetailsAction, type DetailsActionResult } from "@/lib/workspace/actions";
import type { Workspace } from "@/lib/types";

const initialState: DetailsActionResult = {};

/** Settings → contact, opening hours, doctors and the advertising-rule switches. Same fields as onboarding. */
export function DetailsSettings({ workspace, lockedReason }: { workspace: Workspace; lockedReason?: string }) {
  const t = useT();
  const [state, formAction, isPending] = useActionState(updateBusinessDetailsAction, initialState);
  const readOnly = Boolean(lockedReason);
  const { details } = workspace;
  const healthcare = workspace.industry.startsWith("healthcare-");

  useEffect(() => {
    if (state.success) toast.success(t("settings.details.saved"));
    else if (state.errorKey) toast.error(t(state.errorKey));
    else if (state.error) toast.error(state.error);
  }, [state, t]);

  return (
    <SectionCard
      title={t("settings.details.title")}
      description={t("settings.details.description")}
      actions={
        readOnly ? (
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-2 py-1 text-xs text-muted-foreground">
            <Lock className="size-3" /> {lockedReason}
          </span>
        ) : undefined
      }
    >
      <form action={formAction}>
        <fieldset disabled={readOnly || isPending} className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="phone">{t("onboarding.contact.phone")}</Label>
              <Input id="phone" name="phone" defaultValue={details.contact.phone} inputMode="tel" maxLength={20} placeholder={t("onboarding.contact.phonePlaceholder")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="whatsapp">{t("onboarding.contact.whatsapp")}</Label>
              <Input id="whatsapp" name="whatsapp" defaultValue={details.contact.whatsapp} inputMode="tel" maxLength={20} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="addressLine">{t("onboarding.contact.address")}</Label>
              <Input id="addressLine" name="addressLine" defaultValue={details.address.line} maxLength={200} placeholder={t("onboarding.contact.addressPlaceholder")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pincode">{t("onboarding.contact.pincode")}</Label>
              <Input id="pincode" name="pincode" defaultValue={details.address.pincode} inputMode="numeric" maxLength={6} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mapsUrl">{t("onboarding.contact.maps")}</Label>
              <Input id="mapsUrl" name="mapsUrl" defaultValue={details.contact.mapsUrl} inputMode="url" maxLength={400} placeholder="https://maps.app.goo.gl/…" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="reviewUrl">{t("settings.details.reviewUrl")}</Label>
              <Input id="reviewUrl" name="reviewUrl" defaultValue={details.contact.reviewUrl} inputMode="url" maxLength={400} placeholder="https://g.page/r/…/review" aria-describedby="reviewUrl-hint" />
              <p id="reviewUrl-hint" className="text-xs text-muted-foreground">{t("settings.details.reviewUrlHint")}</p>
            </div>
          </div>

          <HoursEditor defaultHours={details.hours} />

          {healthcare && (
            <>
              <DoctorRows defaults={details.team.map((d) => ({ id: d.id, name: d.name, qualification: d.qualification, registrationNo: d.registrationNo, showOnPosts: d.showOnPosts }))} minimum={0} />
              <ComplianceFields aiMark={details.compliance.aiMark} doctorFooter={details.compliance.doctorFooter} showRules={false} />
            </>
          )}

          {!readOnly && (
            <div className="flex justify-end">
              <Button type="submit" disabled={isPending} className="gap-1.5">
                <Save className="size-4" /> {isPending ? t("common.saving") : t("settings.details.save")}
              </Button>
            </div>
          )}
        </fieldset>
      </form>
    </SectionCard>
  );
}
