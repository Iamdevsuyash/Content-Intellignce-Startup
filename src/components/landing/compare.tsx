import Link from "next/link";
import { ArrowRight, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n";
import { Reveal, Stagger, StaggerItem } from "./reveal";

const ROWS = ["1", "2", "3", "4"] as const;

export async function Compare() {
  const { t } = await getT();
  return (
    <section id="comparison" className="scroll-mt-20 border-y border-border bg-surface py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{t("landing.compare.eyebrow")}</p>
          <h2 className="mt-3 text-balance font-heading text-3xl font-bold tracking-tight sm:text-4xl">{t("landing.compare.title")}</h2>
          <p className="mt-4 text-pretty text-muted-foreground">{t("landing.compare.body")}</p>
        </Reveal>

        <Stagger className="mt-12 grid gap-5 md:grid-cols-2">
          <StaggerItem className="h-full">
            <Card className="h-full gap-5 p-7">
              <h3 className="text-lg font-semibold text-muted-foreground">{t("landing.compare.agencyTitle")}</h3>
              <ul className="space-y-3.5">
                {ROWS.map((n) => (
                  <li key={n} className="flex items-start gap-3 text-sm text-muted-foreground">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive">
                      <X className="size-3" />
                    </span>
                    {t(`landing.compare.a${n}` as MessageKey)}
                  </li>
                ))}
              </ul>
            </Card>
          </StaggerItem>

          <StaggerItem className="h-full">
            <Card className="glow-primary h-full gap-5 p-7 ring-primary/40">
              <h3 className="text-lg font-semibold text-primary">{t("landing.compare.sitareTitle")}</h3>
              <ul className="space-y-3.5">
                {ROWS.map((n) => (
                  <li key={n} className="flex items-start gap-3 text-sm font-medium">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-success">
                      <Check className="size-3" />
                    </span>
                    {t(`landing.compare.s${n}` as MessageKey)}
                  </li>
                ))}
              </ul>
              <Button asChild className="mt-auto self-start">
                <Link href="/demo">
                  {t("landing.compare.cta")}
                  <ArrowRight data-icon="inline-end" />
                </Link>
              </Button>
            </Card>
          </StaggerItem>
        </Stagger>
      </div>
    </section>
  );
}
