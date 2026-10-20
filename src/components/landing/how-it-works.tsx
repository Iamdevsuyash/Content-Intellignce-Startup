import { CalendarCheck, Database, Sparkles } from "lucide-react";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n";
import { Reveal, Stagger, StaggerItem } from "./reveal";

const STEPS = [
  { icon: Database, step: "01", id: "s1" },
  { icon: Sparkles, step: "02", id: "s2" },
  { icon: CalendarCheck, step: "03", id: "s3" },
] as const;

export async function HowItWorks() {
  const { t } = await getT();
  return (
    <section id="how-it-works" className="scroll-mt-20 border-y border-border bg-surface py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{t("landing.how.eyebrow")}</p>
          <h2 className="mt-3 text-balance font-heading text-3xl font-bold tracking-tight sm:text-4xl">{t("landing.how.title")}</h2>
        </Reveal>

        <Stagger className="relative mt-14 grid gap-8 md:grid-cols-3">
          <div className="pointer-events-none absolute left-[16.6%] right-[16.6%] top-6 hidden h-px bg-gradient-to-r from-transparent via-border to-transparent md:block" aria-hidden />
          {STEPS.map((s) => {
            const Icon = s.icon;
            return (
              <StaggerItem key={s.step} className="relative">
                <div className="flex items-center gap-3">
                  <span className="relative z-10 inline-flex size-12 items-center justify-center rounded-full border border-border bg-card text-primary">
                    <Icon className="size-5" />
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">{s.step}</span>
                </div>
                <h3 className="mt-5 text-lg font-semibold tracking-tight">{t(`landing.how.${s.id}Title` as MessageKey)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">{t(`landing.how.${s.id}Body` as MessageKey)}</p>
              </StaggerItem>
            );
          })}
        </Stagger>
      </div>
    </section>
  );
}
