"use client";

import { Check, ImagePlus, Loader2 } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { lookAction, type StepState } from "@/app/onboarding/actions";
import { useLocale, useT } from "@/lib/i18n/client";
import { BRAND_PALETTES } from "@/lib/onboarding/palettes";
import { brandThemeCss } from "@/lib/theme/brand-theme";
import { TONE_CHOICES } from "@/lib/onboarding/steps";
import { CONTENT_LANGUAGES, type ContentLanguage, type Tone } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AdditionalDetails, ChoiceCard, SectionLabel } from "./fields";
import { OnboardingShell, StepFooter } from "./shell";

export interface LookDefaults {
  paletteId: string;
  colors: string[];
  tone: Tone;
  language: ContentLanguage;
  logoAssetId: string | null;
  guidelines: string;
}

const SAMPLE: Record<(typeof TONE_CHOICES)[number], "sampleProfessional" | "sampleFriendly" | "sampleEducational"> = {
  professional: "sampleProfessional",
  friendly: "sampleFriendly",
  educational: "sampleEducational",
};

export function LookStep({ defaults, progress }: { defaults: LookDefaults; progress: { index: number; total: number } }) {
  const t = useT();
  const locale = useLocale();
  const [state, action, pending] = useActionState<StepState, FormData>(lookAction, {});
  const [palette, setPalette] = useState(defaults.paletteId);
  const [tone, setTone] = useState<Tone>(TONE_CHOICES.includes(defaults.tone as never) ? defaults.tone : "friendly");
  const [language, setLanguage] = useState<ContentLanguage>(defaults.language);
  const [logoId, setLogoId] = useState<string | null>(defaults.logoAssetId);
  const [uploading, setUploading] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    setUploading(true);
    setLogoError(false);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("type", "logo");
      body.set("description", "Logo");
      const res = await fetch("/api/assets", { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { data?: { id: string } };
      if (!res.ok || !json.data?.id) throw new Error("upload failed");
      setLogoId(json.data.id);
    } catch {
      setLogoError(true);
    } finally {
      setUploading(false);
    }
  };

  // The whole page takes on the chosen colours at once, so the owner sees their own workspace forming.
  const previewCss = brandThemeCss((BRAND_PALETTES.find((p) => p.id === palette) ?? BRAND_PALETTES[0]).colors);

  return (
    <OnboardingShell title={t("onboarding.look.title")} subtitle={t("onboarding.look.subtitle")} progress={progress} canGoBack>
      {previewCss && <style dangerouslySetInnerHTML={{ __html: previewCss }} />}
      <form action={action} className="space-y-7">
        <div className="space-y-3">
          <SectionLabel hint={t("onboarding.look.noLogo")}>{t("onboarding.look.logo")}</SectionLabel>
          <div className="flex items-center gap-4">
            <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-border bg-muted/40">
              {logoId ? (
                // eslint-disable-next-line @next/next/no-img-element -- a private asset served by our own API
                <img src={`/api/assets/${logoId}/file`} alt="" className="size-full object-contain" />
              ) : (
                <ImagePlus className="size-6 text-muted-foreground" />
              )}
            </div>
            <div className="space-y-2">
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void upload(file);
                  e.target.value = "";
                }}
              />
              <Button type="button" variant="outline" disabled={uploading} onClick={() => fileInput.current?.click()} className="h-10 gap-2">
                {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
                {uploading ? t("onboarding.look.logoUploading") : logoId ? t("onboarding.look.changeLogo") : t("onboarding.look.uploadLogo")}
              </Button>
              {logoError && <p className="text-sm text-destructive">{t("onboarding.look.logoFailed")}</p>}
            </div>
          </div>
          <input type="hidden" name="logoAssetId" value={logoId ?? ""} />
        </div>

        <div className="space-y-3">
          <SectionLabel hint={t("onboarding.look.coloursHint")}>{t("onboarding.look.colours")}</SectionLabel>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {BRAND_PALETTES.map((p) => (
              <ChoiceCard key={p.id} name="palette" value={p.id} checked={palette === p.id} onChange={() => setPalette(p.id)} className="flex-col items-start gap-2 p-3">
                <span className="flex gap-1">
                  {p.colors.map((c) => (
                    <span key={c} className="size-6 rounded-full border border-black/10" style={{ background: c }} />
                  ))}
                </span>
                <span className={cn("text-sm", palette === p.id && "font-semibold text-primary")}>{p.name[locale]}</span>
              </ChoiceCard>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <SectionLabel>{t("tones.sampleTitle")}</SectionLabel>
          <div className="space-y-2.5">
            {TONE_CHOICES.map((value) => (
              <ChoiceCard key={value} name="tone" value={value} checked={tone === value} onChange={() => setTone(value)}>
                <span className="space-y-1">
                  <span className={cn("flex items-center gap-1.5 text-sm font-semibold", tone === value && "text-primary")}>
                    {tone === value && <Check className="size-4" />} {t(`tones.${value}`)}
                  </span>
                  <span className="block text-sm leading-relaxed text-muted-foreground">{t(`tones.${SAMPLE[value]}`)}</span>
                </span>
              </ChoiceCard>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <SectionLabel hint={t("onboarding.look.writeInHint")}>{t("onboarding.look.writeIn")}</SectionLabel>
          <div className="grid grid-cols-2 gap-2.5">
            {CONTENT_LANGUAGES.map((l) => (
              <ChoiceCard key={l.code} name="language" value={l.code} checked={language === l.code} onChange={() => setLanguage(l.code)} className="items-center py-3.5">
                <span className={cn("text-base", language === l.code && "font-semibold text-primary")}>{l.nativeLabel}</span>
              </ChoiceCard>
            ))}
          </div>
        </div>

        <AdditionalDetails>
          <div className="space-y-2">
            <Label htmlFor="guidelines" className="text-[15px] font-semibold">{t("onboarding.look.guidelines")}</Label>
            <Textarea id="guidelines" name="guidelines" defaultValue={defaults.guidelines} placeholder={t("onboarding.look.guidelinesPlaceholder")} maxLength={1000} rows={3} className="min-h-24 rounded-2xl px-4 py-3 text-base" />
          </div>
        </AdditionalDetails>
        <StepFooter error={state.error ? t(state.error) : undefined} pending={pending || uploading} label={t("common.finish")} />
      </form>
    </OnboardingShell>
  );
}
