import { Building2, Dumbbell, GraduationCap, HeartPulse, Home, Smile, Sparkles, Stethoscope, User, UtensilsCrossed } from "lucide-react";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n";
import { Reveal, Stagger, StaggerItem } from "./reveal";

const INDUSTRIES = [
  { icon: Smile, id: "i1" },
  { icon: Stethoscope, id: "i2" },
  { icon: HeartPulse, id: "i3" },
  { icon: User, id: "i4" },
  { icon: Dumbbell, id: "i5" },
  { icon: Sparkles, id: "i6" },
  { icon: Home, id: "i7" },
  { icon: GraduationCap, id: "i8" },
  { icon: UtensilsCrossed, id: "i9" },
  { icon: Building2, id: "i10" },
] as const;

export async function Industries() {
  const { t } = await getT();
  return (
    <section id="industries" className="scroll-mt-20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.4fr]">
          <Reveal>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{t("landing.industries.eyebrow")}</p>
            <h2 className="mt-3 text-balance font-heading text-3xl font-bold tracking-tight sm:text-4xl">{t("landing.industries.title")}</h2>
            <p className="mt-4 text-pretty text-muted-foreground">{t("landing.industries.body")}</p>
          </Reveal>

          <Stagger className="grid grid-cols-2 gap-3 sm:grid-cols-3" gap={0.04}>
            {INDUSTRIES.map((i) => {
              const Icon = i.icon;
              return (
                <StaggerItem key={i.id}>
                  <div className="flex items-center gap-3 rounded-full border border-border bg-card px-4 py-3 text-sm font-medium transition-colors hover:border-primary/40">
                    <Icon className="size-4 shrink-0 text-primary" />
                    <span className="truncate">{t(`landing.industries.${i.id}` as MessageKey)}</span>
                  </div>
                </StaggerItem>
              );
            })}
          </Stagger>
        </div>
      </div>
    </section>
  );
}
