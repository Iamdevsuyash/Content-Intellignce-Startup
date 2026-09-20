import { BarChart3, Gauge, Lightbulb, Map, TrendingUp, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Reveal, Stagger, StaggerItem } from "./reveal";

const FEATURES = [
  {
    icon: Lightbulb,
    question: "What should I post?",
    title: "AI Content Generator",
    body: "Hooks, reel scripts, scene breakdowns, captions and hashtags tailored to your industry, platform, audience and tone.",
  },
  {
    icon: TrendingUp,
    question: "What topics are trending in my industry?",
    title: "Trend Intelligence",
    body: "Topics, hashtags, reel formats and seasonal windows scored for growth, competition, relevance and opportunity.",
  },
  {
    icon: Gauge,
    question: "Will this content perform?",
    title: "Performance Predictor",
    body: "An explainable 0–100 score with expected reach, engagement and virality — plus the edits that move the number.",
  },
  {
    icon: BarChart3,
    question: "Why is my content not growing?",
    title: "Content Analytics",
    body: "Every post by reach, saves, shares and score. See which formats, categories and posting times actually drive growth.",
  },
  {
    icon: Users,
    question: "What are competitors doing?",
    title: "Competitor Intelligence",
    body: "Posting frequency, engagement, top content and trend adoption side by side — with an AI content gap analysis.",
  },
  {
    icon: Map,
    question: "What should my content strategy be?",
    title: "AI Strategist & Calendar",
    body: "A 30-day personalised plan dropped straight into a drag-and-drop calendar, and a strategist you can ask anything.",
  },
];

export function Features() {
  return (
    <section id="features" className="scroll-mt-20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Product</p>
          <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Six questions. One answer engine.</h2>
          <p className="mt-4 text-pretty text-muted-foreground">Sitare combines analytics, trend intelligence, prediction and an AI strategist so every post starts with evidence, not guesswork.</p>
        </Reveal>

        <Stagger className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <StaggerItem key={f.title} className="h-full">
                <Card className="group h-full gap-3 p-6 transition-colors hover:ring-primary/40">
                  <span className="inline-flex size-10 items-center justify-center rounded-lg bg-primary/12 text-primary">
                    <Icon className="size-5" />
                  </span>
                  <p className="mt-2 text-xs font-medium text-muted-foreground">“{f.question}”</p>
                  <h3 className="text-[15px] font-semibold tracking-tight">{f.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{f.body}</p>
                </Card>
              </StaggerItem>
            );
          })}
        </Stagger>
      </div>
    </section>
  );
}
