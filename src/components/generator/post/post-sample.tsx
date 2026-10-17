"use client";

import { Check } from "lucide-react";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { useT } from "@/lib/i18n/client";
import type { PreviewBusiness } from "./post-preview";

/** What the business already has switched on that every post gets without being asked (clinic rules). */
export interface AutomaticExtras {
  doctorFooter: boolean;
  aiMark: boolean;
}

/**
 * A quick sample beside the form: the business's name and colours with the topic as it is typed, so
 * the owner sees something take shape before pressing the button. It shows the style, not the finished
 * post (that is designed and written when they press "Create"), and says so.
 */
export function PostSample({ business, topic, automatic }: { business: PreviewBusiness; topic: string; automatic?: AutomaticExtras }) {
  const t = useT();
  const headline = topic.trim();
  const extras = [automatic?.doctorFooter ? t("generator.form.autoDoctorFooter") : "", automatic?.aiMark ? t("generator.form.autoAiMark") : ""].filter(Boolean);

  return (
    <aside className="space-y-4" aria-label={t("generator.form.sampleTitle")}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{t("generator.form.sampleTitle")}</h2>
        <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">{t("generator.form.samplePreview")}</span>
      </div>

      <div className="relative flex aspect-square w-full flex-col justify-between overflow-hidden rounded-[28px] bg-primary p-7 text-primary-foreground shadow-xl sm:p-8">
        <div className="absolute -right-14 -top-14 size-52 rounded-full bg-primary-foreground/10" aria-hidden />
        <div className="absolute bottom-7 right-7 size-14 rounded-full bg-warning" aria-hidden />
        <div className="relative flex items-center gap-2.5">
          {business.logoAssetId ? (
            <AssetThumb asset={{ id: business.logoAssetId, type: "logo", description: business.name }} className="size-9 rounded-xl bg-white [&_img]:p-1" />
          ) : (
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary-foreground text-[15px] font-bold text-primary">{business.name.charAt(0).toUpperCase()}</span>
          )}
          <span className="truncate text-sm font-semibold">{business.name}</span>
        </div>
        <p className={headline ? "relative line-clamp-5 max-w-[85%] break-words text-3xl font-semibold leading-[1.1] tracking-tight" : "relative max-w-[85%] text-3xl font-semibold leading-[1.1] tracking-tight opacity-60"}>
          {headline || t("generator.form.sampleEmpty")}
        </p>
        <p className="relative truncate pr-20 text-xs opacity-80">{business.location || business.name}</p>
      </div>
      <p className="px-1 text-sm leading-relaxed text-muted-foreground">{t("generator.form.sampleNote")}</p>

      {extras.length > 0 && (
        <div className="space-y-3 rounded-3xl border border-border bg-card p-5">
          <h3 className="text-sm font-semibold">{t("generator.form.automaticTitle")}</h3>
          <ul className="space-y-2.5">
            {extras.map((label) => (
              <li key={label} className="flex items-center gap-3 text-sm text-muted-foreground">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                  <Check className="size-3.5" strokeWidth={3} />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
