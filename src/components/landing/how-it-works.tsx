import { CalendarCheck, Database, Sparkles } from "lucide-react";
import { Reveal, Stagger, StaggerItem } from "./reveal";

const STEPS = [
  {
    icon: Database,
    step: "01",
    title: "Bring your data — or start with the demo",
    body: "Connect Instagram, Facebook, YouTube or LinkedIn, or open the seeded SmileCare Dental workspace: 50 posts, 6 months of analytics, 12 trends and 5 competitors.",
  },
  {
    icon: Sparkles,
    step: "02",
    title: "AI analyses what actually works",
    body: "Sitare scores every post, finds the formats, topics and posting times that grow your account, and maps rising trends against your competitors.",
  },
  {
    icon: CalendarCheck,
    step: "03",
    title: "Predict, plan and publish with confidence",
    body: "Score ideas before you post, generate scripts, and let the strategist build a 30-day calendar you can drag, schedule and ship.",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 border-y border-border bg-surface py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">How it works</p>
          <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">From raw metrics to a plan in three steps</h2>
        </Reveal>

        <Stagger className="relative mt-14 grid gap-8 md:grid-cols-3">
          <div className="pointer-events-none absolute left-[16.6%] right-[16.6%] top-6 hidden h-px bg-gradient-to-r from-transparent via-border to-transparent md:block" aria-hidden />
          {STEPS.map((s) => {
            const Icon = s.icon;
            return (
              <StaggerItem key={s.step} className="relative">
                <div className="flex items-center gap-3">
                  <span className="relative z-10 inline-flex size-12 items-center justify-center rounded-xl border border-border bg-card text-primary">
                    <Icon className="size-5" />
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">{s.step}</span>
                </div>
                <h3 className="mt-5 text-[15px] font-semibold tracking-tight">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
              </StaggerItem>
            );
          })}
        </Stagger>
      </div>
    </section>
  );
}
