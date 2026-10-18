import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { BusinessStep } from "@/components/onboarding/business-step";
import { ContactStep } from "@/components/onboarding/contact-step";
import { DoctorsStep } from "@/components/onboarding/doctors-step";
import { FinishStep } from "@/components/onboarding/finish-step";
import { LanguageStep } from "@/components/onboarding/language-step";
import { LookStep } from "@/components/onboarding/look-step";
import { OfferingStep } from "@/components/onboarding/offering-step";
import { BrandTheme } from "@/components/theme/brand-theme";
import { getCurrentUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { HOME_PATH } from "@/lib/features";
import { I18nProvider } from "@/lib/i18n/client";
import { LOCALE_COOKIE, type Locale } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n/server";
import { themeColors } from "@/lib/theme/identity";
import { getThemeMode } from "@/lib/theme/server";
import { currentStep, findInProgress } from "@/lib/onboarding/apply";
import { BRAND_PALETTES } from "@/lib/onboarding/palettes";
import { localizedGroups } from "@/lib/onboarding/suggest";
import { stepsFor, type OnboardingStep } from "@/lib/onboarding/steps";
import { CONTENT_LANGUAGES, type Workspace } from "@/lib/types";
import { getVertical, seasonalTopics } from "@/lib/verticals";
import { isOnboarded } from "@/lib/workspace/details";
import { contentLanguageOf } from "@/lib/workspace/language";

export const metadata: Metadata = { title: "Set up your business" };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const repo = await getRepository();
  const memberships = await repo.getUserWorkspaces(user.id);
  const locale = await getLocale();
  const inProgress = findInProgress(memberships);
  const { done } = await searchParams;

  // Once the business exists the page wears its colours (and its kind of business's light or dark).
  let themed: Workspace | null = inProgress;
  let content;
  if (inProgress) {
    content = <StepFor workspace={inProgress} locale={locale} />;
  } else if (memberships.length > 0) {
    // Set up already: only the "all set" screen right after finishing is shown here.
    const finished = memberships
      .map((m) => m.workspace)
      .filter((w) => isOnboarded(w) && w.details.onboarding.completedAt)
      .sort((a, b) => (b.details.onboarding.completedAt ?? "").localeCompare(a.details.onboarding.completedAt ?? ""))[0];
    if (done !== "1" || !finished) redirect(HOME_PATH);
    themed = finished;
    content = <Finish workspace={finished} locale={locale} />;
  } else {
    // A brand-new user: language first (until they have chosen one), then the business.
    const chosen = (await cookies()).has(LOCALE_COOKIE);
    content = chosen ? (
      <BusinessStep defaults={{ industry: null, name: "", city: "", locality: "" }} progress={{ index: 1, total: stepsFor("healthcare-skin").length }} canGoBack={false} />
    ) : (
      <LanguageStep locale={locale} />
    );
  }

  return (
    <I18nProvider locale={locale}>
      {themed && <BrandTheme colors={themeColors(themed)} mode={await getThemeMode(themed.industry)} />}
      <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-8 sm:py-12">
        <div className="w-full max-w-xl">{content}</div>
      </div>
    </I18nProvider>
  );
}

function StepFor({ workspace, locale }: { workspace: Workspace; locale: Locale }) {
  const step: OnboardingStep = currentStep(workspace);
  const steps = stepsFor(workspace.industry);
  const progress = { index: Math.max(1, steps.indexOf(step) + 1), total: steps.length };
  const { details, brand } = workspace;
  const pack = getVertical(workspace.industry);
  const pickAll = (items: { en: string; hi: string }[]) => items.map((i) => i[locale]);

  switch (step) {
    case "business":
      return <BusinessStep defaults={{ industry: workspace.industry, name: workspace.name, city: details.address.city, locality: details.address.locality }} progress={progress} canGoBack={false} />;
    case "offering":
      return (
        <OfferingStep
          options={{ specialties: pickAll(pack.specialties), services: pickAll(pack.services), audiences: pickAll(pack.audiences), goals: pickAll(pack.goals) }}
          related={localizedGroups(pack, locale)}
          defaults={{ specialties: details.specialties, services: brand.services, audience: brand.targetAudience ? brand.targetAudience.split(", ").filter(Boolean) : [], goals: brand.goals, usp: brand.usp }}
          progress={progress}
        />
      );
    case "contact":
      return (
        <ContactStep
          defaults={{ phone: details.contact.phone, whatsapp: details.contact.whatsapp, addressLine: details.address.line, pincode: details.address.pincode, mapsUrl: details.contact.mapsUrl, hours: details.hours }}
          progress={progress}
        />
      );
    case "doctors":
      return (
        <DoctorsStep
          defaults={{
            doctors: details.team.map((t) => ({ id: t.id, name: t.name, qualification: t.qualification, registrationNo: t.registrationNo, showOnPosts: t.showOnPosts })),
            aiMark: details.compliance.aiMark,
            doctorFooter: details.compliance.doctorFooter,
          }}
          progress={progress}
        />
      );
    case "look": {
      const palette = BRAND_PALETTES.find((p) => p.colors.join() === brand.colors.join());
      return (
        <LookStep
          defaults={{ paletteId: palette?.id ?? BRAND_PALETTES[0].id, colors: brand.colors, tone: brand.tone, language: contentLanguageOf(brand.language) ?? locale, logoAssetId: brand.logoAssetId, guidelines: brand.guidelines }}
          progress={progress}
        />
      );
    }
  }
}

function Finish({ workspace, locale }: { workspace: Workspace; locale: Locale }) {
  const pack = getVertical(workspace.industry);
  const { details, brand } = workspace;
  const contact = [details.contact.phone, details.contact.whatsapp && details.contact.whatsapp !== details.contact.phone ? `WhatsApp ${details.contact.whatsapp}` : ""].filter(Boolean).join(" · ");
  const language = CONTENT_LANGUAGES.find((l) => l.code === contentLanguageOf(brand.language))?.nativeLabel ?? brand.language;
  const firstTopic = seasonalTopics(workspace.industry, new Date())[0]?.topic[locale] ?? pack.postTypes[0]?.starter[locale].trim() ?? "";
  return (
    <FinishStep
      summary={{
        name: workspace.name,
        kind: pack.label[locale],
        place: workspace.location,
        services: brand.services,
        contact,
        doctors: details.team.filter((t) => t.showOnPosts).map((t) => t.name),
        language,
        firstTopic,
        homePath: HOME_PATH,
      }}
    />
  );
}
