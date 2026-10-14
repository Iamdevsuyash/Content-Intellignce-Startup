import { BarChart3, Gauge, Lightbulb, Map, TrendingUp, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n";
import { Reveal, Stagger, StaggerItem } from "./reveal";

const FEATURES = [
  { icon: Lightbulb, id: "f1" },
  { icon: TrendingUp, id: "f2" },
  { icon: Gauge, id: "f3" },
  { icon: BarChart3, id: "f4" },
  { icon: Users, id: "f5" },
  { icon: Map, id: "f6" },
] as const;

export async function Features() {
  const { t } = await getT();
  return (
    <section id="features" className="scroll-mt-20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{t("landing.features.eyebrow")}</p>
          <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">{t("landing.features.title")}</h2>
          <p className="mt-4 text-pretty text-muted-foreground">{t("landing.features.body")}</p>
        </Reveal>

        <Stagger className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <StaggerItem key={f.id} className="h-full">
                <Card className="group h-full gap-3 p-6 transition-colors hover:ring-primary/40">
                  <span className="inline-flex size-10 items-center justify-center rounded-lg bg-primary/12 text-primary">
                    <Icon className="size-5" />
                  </span>
                  <p className="mt-2 text-xs font-medium text-muted-foreground">“{t(`landing.features.${f.id}Question` as MessageKey)}”</p>
                  <h3 className="text-[15px] font-semibold tracking-tight">{t(`landing.features.${f.id}Title` as MessageKey)}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{t(`landing.features.${f.id}Body` as MessageKey)}</p>
                </Card>
              </StaggerItem>
            );
          })}
        </Stagger>
      </div>
    </section>
  );
}
