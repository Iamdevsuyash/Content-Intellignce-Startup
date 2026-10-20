"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, MessageCircle, Play, Sparkles } from "lucide-react";
import { AnimatedBrandName } from "@/components/shared/animated-brand-name";
import { Logo } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n";

const ease = [0.22, 1, 0.36, 1] as const;

const CARDS = [
  { id: "c1", handle: "smilecare.dental", emoji: "🦷", hue: 285 },
  { id: "c2", handle: "ironhouse.indore", emoji: "💪", hue: 240 },
  { id: "c3", handle: "glowstudio.lko", emoji: "💄", hue: 340 },
] as const;

/** Sample post tile — purely decorative, drawn with CSS so the page needs no external images. */
function SampleCard({ id, handle, emoji, hue }: (typeof CARDS)[number]) {
  const t = useT();
  const k = (suffix: string) => t(`landing.hero.${id}${suffix}` as MessageKey);
  return (
    <div className="w-[230px] flex-none overflow-hidden rounded-3xl bg-card ring-1 ring-foreground/10 shadow-[0_18px_40px_-18px_rgb(0_0_0/0.5)]">
      <div className="flex items-center gap-2.5 px-3.5 py-3">
        <span className="flex size-8 items-center justify-center rounded-full text-base" style={{ background: `oklch(0.6 0.16 ${hue} / 0.25)` }} aria-hidden>
          {emoji}
        </span>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-xs font-semibold">{handle}</div>
          <div className="truncate text-[11px] text-muted-foreground">{k("Place")}</div>
        </div>
      </div>
      <div
        className="relative flex h-[210px] flex-col justify-between p-4"
        style={{ background: `linear-gradient(150deg, oklch(0.5 0.18 ${hue}), oklch(0.28 0.08 ${hue}))` }}
      >
        <span className="text-[10px] font-bold uppercase tracking-wider text-white/80">{k("Tag")}</span>
        <span className="absolute bottom-3 right-3 text-6xl opacity-30" aria-hidden>
          {emoji}
        </span>
        <span className="relative max-w-[150px] font-heading text-lg font-bold leading-tight text-white">{k("Title")}</span>
      </div>
      <div className="px-3.5 py-3 text-[11px] font-semibold text-success">{k("Stat")}</div>
    </div>
  );
}

function Feed() {
  const items = [...CARDS, ...CARDS];
  return (
    <div className="relative mx-auto h-[560px] w-full max-w-[520px] [mask-image:linear-gradient(to_bottom,transparent,black_12%,black_88%,transparent)]" aria-hidden>
      <div className="absolute inset-0 flex justify-center gap-4 overflow-hidden">
        <div className="animate-feed-up flex flex-col gap-4 pt-6">
          {items.map((c, i) => (
            <SampleCard key={`a${i}`} {...c} />
          ))}
        </div>
        <div className="animate-feed-down flex -translate-y-1/2 flex-col gap-4">
          {[...items].reverse().map((c, i) => (
            <SampleCard key={`b${i}`} {...c} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function Hero() {
  const t = useT();
  return (
    <section className="relative overflow-hidden pt-28 pb-16 sm:pt-36 sm:pb-24">
      <div className="pointer-events-none absolute -left-24 top-0 h-[420px] w-[420px] rounded-full bg-primary/15 blur-[130px]" aria-hidden />
      <div className="pointer-events-none absolute -right-20 top-1/3 h-[380px] w-[380px] rounded-full bg-chart-2/15 blur-[130px]" aria-hidden />

      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="flex flex-col items-start gap-6">
          <div className="flex items-center gap-3">
            <Logo className="size-11 rounded-xl sm:size-12" />
            <AnimatedBrandName className="font-heading text-3xl font-extrabold tracking-tight sm:text-4xl" delay={0.15} />
          </div>
          <motion.span
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease }}
            className="inline-flex items-center gap-2.5 rounded-full border border-primary/30 bg-primary/10 px-4 py-2 text-xs font-semibold text-primary"
          >
            <Sparkles className="size-3.5" />
            <span className="uppercase tracking-wider">{t("landing.hero.badge")}</span>
            <span className="text-muted-foreground">|</span>
            <span className="text-foreground/80">{t("landing.hero.tagline")}</span>
          </motion.span>

          <motion.h1
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease, delay: 0.08 }}
            className="text-balance font-heading text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl"
          >
            {t("landing.hero.titleLead")}{" "}
            <span className="text-muted-foreground line-through decoration-destructive/80 decoration-4">{t("landing.hero.titleStrike")}</span> {t("landing.hero.titleEnd")}{" "}
            <span className="text-gradient">{t("landing.hero.titleAccent")}</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease, delay: 0.16 }}
            className="max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg"
          >
            {t("landing.hero.body")}
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease, delay: 0.24 }}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <Button asChild size="lg" className="glow-primary">
              <Link href="/demo">
                {t("landing.hero.tryDemo")}
                <ArrowRight data-icon="inline-end" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <a href="#how-it-works">
                <Play data-icon="inline-start" />
                {t("landing.hero.seeHow")}
              </a>
            </Button>
          </motion.div>

          <motion.dl
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.4 }}
            className="mt-2 grid w-full max-w-lg grid-cols-3 gap-4 border-t border-border pt-6"
          >
            {(["m1", "m2", "m3"] as const).map((m) => (
              <div key={m}>
                <dt className="font-heading text-xl font-bold sm:text-2xl">{t(`landing.hero.${m}Value` as MessageKey)}</dt>
                <dd className="mt-0.5 text-xs leading-snug text-muted-foreground">{t(`landing.hero.${m}Label` as MessageKey)}</dd>
              </div>
            ))}
          </motion.dl>

          <p className="text-xs text-muted-foreground">{t("landing.hero.note")}</p>
        </div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease, delay: 0.2 }} className="relative">
          <Feed />

          <div className="animate-float-y absolute -left-2 top-20 z-10 w-64 rounded-3xl bg-card/95 p-4 shadow-xl ring-1 ring-primary/30 backdrop-blur sm:-left-6">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-primary">
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/70" />
                <span className="relative inline-flex size-2.5 rounded-full bg-primary" />
              </span>
              {t("landing.hero.renderTitle")}
            </div>
            <div className="mb-2 truncate text-xs font-medium">{t("landing.hero.renderCampaign")}</div>
            <div className="mb-2.5 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-primary to-chart-2" />
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
              <span className="rounded-full bg-success/15 px-2 py-0.5 text-success">{t("landing.hero.chipBrand")}</span>
              <span className="rounded-full bg-success/15 px-2 py-0.5 text-success">{t("landing.hero.chipCaption")}</span>
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-primary">{t("landing.hero.chipTags")}</span>
            </div>
          </div>

          <div className="absolute -right-1 bottom-14 z-10 flex items-center gap-3 rounded-3xl bg-card/95 px-4 py-3 shadow-xl ring-1 ring-chart-2/30 backdrop-blur sm:-right-4">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <MessageCircle className="size-5" />
            </span>
            <div className="leading-tight">
              <div className="flex items-center gap-2 text-xs font-semibold">
                {t("landing.hero.enquiryTitle")}
                <span className="text-[10px] font-normal text-muted-foreground">{t("landing.hero.enquiryNow")}</span>
              </div>
              <div className="mt-0.5 text-xs font-medium text-primary">{t("landing.hero.enquiryMsg")}</div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
