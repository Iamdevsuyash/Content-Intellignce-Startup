import { Building2, Dumbbell, GraduationCap, HeartPulse, Home, Smile, Sparkles, Stethoscope, User, UtensilsCrossed } from "lucide-react";
import { Reveal, Stagger, StaggerItem } from "./reveal";

const INDUSTRIES = [
  { icon: Smile, label: "Dental clinics" },
  { icon: Stethoscope, label: "Doctors & clinics" },
  { icon: HeartPulse, label: "Hospitals & wellness" },
  { icon: User, label: "Personal brands" },
  { icon: Dumbbell, label: "Fitness studios" },
  { icon: Sparkles, label: "Beauty & skincare" },
  { icon: Home, label: "Real estate" },
  { icon: GraduationCap, label: "Education & coaching" },
  { icon: UtensilsCrossed, label: "Restaurants & cafés" },
  { icon: Building2, label: "Local businesses" },
];

export function Industries() {
  return (
    <section id="industries" className="scroll-mt-20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.4fr]">
          <Reveal>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Built for</p>
            <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Businesses that win on trust, not just reach</h2>
            <p className="mt-4 text-pretty text-muted-foreground">
              Healthcare, local services and personal brands have different rules: educational content outperforms promotion, local relevance matters, and credibility is the growth engine. Sitare&apos;s scoring, trends and recommendations are tuned for exactly that.
            </p>
          </Reveal>

          <Stagger className="grid grid-cols-2 gap-3 sm:grid-cols-3" gap={0.04}>
            {INDUSTRIES.map((i) => {
              const Icon = i.icon;
              return (
                <StaggerItem key={i.label}>
                  <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm font-medium transition-colors hover:border-primary/40">
                    <Icon className="size-4 shrink-0 text-primary" />
                    <span className="truncate">{i.label}</span>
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
