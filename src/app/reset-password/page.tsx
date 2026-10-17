import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = { title: "Reset password" };

/** Reached from the emailed reset link (via /auth/callback), which has already signed the user in. */
export default async function ResetPasswordPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?error=auth_callback_failed");

  const locale = await getLocale();
  return (
    <I18nProvider locale={locale}>
      <ResetPasswordForm />
    </I18nProvider>
  );
}
