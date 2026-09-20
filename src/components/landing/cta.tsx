import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Reveal } from "./reveal";

const PROOF = ["Built for clinics, creators and local businesses", "Explainable predictions, not black boxes", "Bring your own AI: Claude, Gemini or OpenAI", "Works offline with a full demo workspace"];

export function ProofStrip() {
  return (
    <section className="border-y border-border bg-surface py-8">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <ul className="grid gap-3 text-center text-sm text-muted-foreground sm:grid-cols-2 lg:grid-cols-4">
          {PROOF.map((p) => (
            <li key={p} className="flex items-center justify-center gap-2">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden />
              {p}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal>
          <div className="relative overflow-hidden rounded-2xl border border-border bg-card px-6 py-14 text-center sm:px-12">
            <div className="grid-bg pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_60%_80%_at_50%_50%,black,transparent)]" aria-hidden />
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-48 w-96 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/20 blur-[90px]" aria-hidden />
            <div className="relative">
              <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Stop guessing. Start posting what works.</h2>
              <p className="mx-auto mt-4 max-w-xl text-pretty text-muted-foreground">Open the demo workspace and see the dashboard, trends, predictor, competitors, calendar and AI strategist in under a minute.</p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button asChild size="lg" className="h-11 px-5 text-[15px] glow-primary">
                  <Link href="/demo">
                    Try Demo
                    <ArrowRight data-icon="inline-end" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="h-11 px-5 text-[15px]">
                  <a href="#features">Explore features</a>
                </Button>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
