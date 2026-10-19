import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";
import { Reveal } from "./reveal";

const PROOF = ["landing.proof.p1", "landing.proof.p2", "landing.proof.p3", "landing.proof.p4"] as const;

/** Scrolling strip of promises under the hero; it pauses for people who prefer reduced motion. */
export async function ProofStrip() {
  const { t } = await getT();
  const row = (suffix: string) => (
    <ul className="flex shrink-0 items-center gap-10 pr-10" aria-hidden={suffix === "dup"}>
      {PROOF.map((p) => (
        <li key={`${p}${suffix}`} className="flex items-center gap-3 whitespace-nowrap text-sm font-semibold text-muted-foreground sm:text-base">
          <span className="size-2 rounded-full bg-primary" aria-hidden />
          {t(p)}
        </li>
      ))}
    </ul>
  );
  return (
    <section className="overflow-hidden border-y border-border bg-surface py-6">
      <div className="animate-marquee flex w-max [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
        {row("a")}
        {row("dup")}
      </div>
    </section>
  );
}

export async function FinalCta() {
  const { t } = await getT();
  return (
    <section id="start" className="scroll-mt-20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] border border-border bg-card px-6 py-16 text-center shadow-[0_1px_2px_rgb(0_0_0/0.03),0_24px_60px_-24px_rgb(0_0_0/0.35)] sm:px-12">
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/20 blur-[100px]" aria-hidden />
            <div className="relative">
              <h2 className="text-balance font-heading text-3xl font-bold tracking-tight sm:text-4xl">{t("landing.cta.title")}</h2>
              <p className="mx-auto mt-4 max-w-xl text-pretty text-muted-foreground">{t("landing.cta.body")}</p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button asChild size="lg" className="glow-primary">
                  <Link href="/demo">
                    {t("landing.cta.tryDemo")}
                    <ArrowRight data-icon="inline-end" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <a href="#features">{t("landing.cta.explore")}</a>
                </Button>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
