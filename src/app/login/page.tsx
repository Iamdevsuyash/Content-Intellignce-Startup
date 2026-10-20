import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HOME_PATH } from "@/lib/features";
import { getCurrentUser } from "@/lib/auth/session";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale } from "@/lib/i18n/server";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [locale, { error }] = await Promise.all([getLocale(), searchParams]);
  // Already signed in: nothing to do here, and no second account.
  if (await getCurrentUser()) redirect(HOME_PATH);
  return (
    <I18nProvider locale={locale}>
      {/* Google sign-in only shows once the provider is switched on in the Supabase project. */}
      <LoginForm googleEnabled={process.env.NEXT_PUBLIC_GOOGLE_AUTH === "true"} error={error} />
    </I18nProvider>
  );
}
