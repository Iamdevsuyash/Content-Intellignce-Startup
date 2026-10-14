import type { Metadata } from "next";
import { FinalCta, ProofStrip } from "@/components/landing/cta";
import { Features } from "@/components/landing/features";
import { Footer } from "@/components/landing/footer";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Industries } from "@/components/landing/industries";
import { LandingNav } from "@/components/landing/nav";
import { DashboardPreview } from "@/components/landing/preview";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale } from "@/lib/i18n/server";

export const metadata: Metadata = {
  title: "Sitare — Content Intelligence | Know What Content Will Work Before You Post",
  description:
    "AI-powered social media analytics, trend intelligence, performance prediction and content strategy for clinics, doctors, businesses and personal brands. Try the demo — no login required.",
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
          <HowItWorks />
          <DashboardPreview />
          <Industries />
          <FinalCta />
        </main>
        <Footer />
      </div>
    </I18nProvider>
  );
}
