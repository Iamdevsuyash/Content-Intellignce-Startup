"use client";

import { Building2, Palette, Phone, Send, UserRound, Wrench, type LucideIcon } from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n";
import type { ProfileGap } from "@/lib/theme/identity";
import { cn } from "@/lib/utils";

export type SettingsSection = "profile" | "brand" | "contact" | "publishing" | "account" | "advanced";

const SECTIONS: Record<SettingsSection, { icon: LucideIcon; label: MessageKey }> = {
  profile: { icon: Building2, label: "settings.nav.profile" },
  brand: { icon: Palette, label: "settings.nav.brand" },
  contact: { icon: Phone, label: "settings.nav.contact" },
  publishing: { icon: Send, label: "settings.nav.publishing" },
  account: { icon: UserRound, label: "settings.nav.account" },
  advanced: { icon: Wrench, label: "settings.nav.advanced" },
};

/** Old links like /settings#ai keep working: the hash picks the section it used to scroll to. */
const HASH_TO_SECTION: Record<string, SettingsSection> = {
  profile: "profile",
  brand: "brand",
  contact: "contact",
  details: "contact",
  publishing: "publishing",
  connections: "publishing",
  account: "account",
  advanced: "advanced",
  ai: "advanced",
  data: "advanced",
};

const SectionContext = createContext<{ active: SettingsSection; open: (s: SettingsSection) => void }>({ active: "profile", open: () => {} });
export const useSettingsSection = () => useContext(SectionContext);

/** One page of Settings. Hidden (not unmounted) while another is open, so nothing typed is lost by switching. */
export function SettingsPane({ id, children, className }: { id: SettingsSection; children: ReactNode; className?: string }) {
  const { active } = useSettingsSection();
  return (
    <div hidden={active !== id} className={className}>
      {children}
    </div>
  );
}

/** Left menu on a computer, a row of pills on a phone, with one section shown at a time. */
export function SettingsLayout({ sections, top, children }: { sections: SettingsSection[]; top?: ReactNode; children: ReactNode }) {
  const t = useT();
  const [active, setActive] = useState<SettingsSection>(sections[0]);

  useEffect(() => {
    // Read after mount so the server and first client render agree.
    const fromHash = () => {
      const target = HASH_TO_SECTION[window.location.hash.replace("#", "")];
      if (target && sections.includes(target)) setActive(target);
    };
    const id = window.setTimeout(fromHash, 0);
    window.addEventListener("hashchange", fromHash);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("hashchange", fromHash);
    };
  }, [sections]);

  const open = (section: SettingsSection) => {
    setActive(section);
    window.scrollTo({ top: 0 });
    document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <SectionContext.Provider value={{ active, open }}>
      {top}
      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10">
        <nav aria-label={t("settings.nav.label")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-thin lg:sticky lg:top-24 lg:mx-0 lg:flex-col lg:gap-1 lg:self-start lg:overflow-visible lg:px-0">
          {sections.map((id) => {
            const { icon: Icon, label } = SECTIONS[id];
            const on = active === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={on ? "page" : undefined}
                onClick={() => open(id)}
                className={cn(
                  "flex min-h-11 shrink-0 items-center gap-3 rounded-full px-4 text-[15px] transition-colors lg:min-h-12 lg:rounded-2xl lg:px-4",
                  on ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className={cn("size-5 shrink-0", on && "text-primary")} />
                {t(label)}
              </button>
            );
          })}
        </nav>
        <div className="min-w-0 space-y-6">{children}</div>
      </div>
    </SectionContext.Provider>
  );
}

const GAP_SECTION: Record<ProfileGap, SettingsSection> = { logo: "brand", colors: "brand", contact: "contact", hours: "contact", doctors: "contact" };
const GAP_MESSAGE: Record<ProfileGap, MessageKey> = {
  logo: "workspace.gapLogo",
  colors: "workspace.gapColors",
  contact: "workspace.gapContact",
  hours: "workspace.gapHours",
  doctors: "workspace.gapDoctors",
};

/** How complete the profile is, and the one next thing worth adding. */
export function CompletenessCard({ done, total, gaps }: { done: number; total: number; gaps: ProfileGap[] }) {
  const t = useT();
  const { open } = useSettingsSection();
  const percent = Math.round((done / Math.max(total, 1)) * 100);
  const next = gaps[0];
  return (
    <div className="mb-8 flex flex-col gap-4 rounded-3xl border border-border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:gap-6 sm:p-6">
      <div className="min-w-0 flex-1 space-y-3">
        <div className="text-lg font-semibold tracking-tight">{next ? t("settings.completeness.title", { n: percent }) : t("settings.completeness.done")}</div>
        <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${percent}%` }} />
        </div>
        <p className="text-sm text-muted-foreground">{next ? t(GAP_MESSAGE[next]) : t("settings.completeness.doneBody")}</p>
      </div>
      {next && (
        <Button type="button" size="lg" className="shrink-0" onClick={() => open(GAP_SECTION[next])}>
          {t("workspace.gapAction")}
        </Button>
      )}
    </div>
  );
}
