import type { Metadata } from "next";
import { FinalCta, ProofStrip } from "@/components/landing/cta";
import { Compare } from "@/components/landing/compare";
import { Features } from "@/components/landing/features";
import { Footer } from "@/components/landing/footer";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Industries } from "@/components/landing/industries";
import { LandingNav } from "@/components/landing/nav";
import { BRAND_NAME } from "@/lib/brand";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale } from "@/lib/i18n/server";

export const metadata: Metadata = {
  title: `${BRAND_NAME} — AI content for local businesses | Social media agency ki fees bandh`,
  description:
    "Daily branded posts, reel scripts and Hindi-English captions for clinics, salons, gyms and local businesses — made by AI from your logo, photos and services. Try the demo, no login required.",
};

export default async function LandingPage() {
  const locale = await getLocale();
  return (
    <I18nProvider locale={locale}>
      <div className="flex min-h-dvh flex-col overflow-x-clip bg-background text-foreground">
        <LandingNav />
        <main className="flex-1">
          <Hero />
          <ProofStrip />
          <Features />
          <Compare />
          <HowItWorks />
          <Industries />
          <FinalCta />
        </main>
        <Footer />
      </div>
    </I18nProvider>
  );
}
