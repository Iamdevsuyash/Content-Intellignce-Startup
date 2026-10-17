"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowRight, Lock, Mail, Sparkles, User as UserIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Logo } from "@/components/shared/logo";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { sendMagicLinkAction, signInAction, signInWithGoogleAction, signUpAction, type AuthActionResult } from "@/lib/auth/actions";
import { useT } from "@/lib/i18n/client";

const initialState: AuthActionResult = {};

export function LoginForm({ googleEnabled, error }: { googleEnabled: boolean; /** `?error=` from a failed Google or email-link sign-in. */ error?: string }) {
  const t = useT();
  const [signInState, signInFormAction, isSignInPending] = useActionState(signInAction, initialState);
  const [signUpState, signUpFormAction, isSignUpPending] = useActionState(signUpAction, initialState);
  const [magicState, magicFormAction, isMagicPending] = useActionState(sendMagicLinkAction, initialState);

  return (
    <div className="flex min-h-dvh bg-background">
      <BrandPanel />
      <div className="flex flex-1 items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-[420px] space-y-7">
          <div className="space-y-2">
            <Link href="/" className="mb-6 flex items-center gap-2 lg:hidden">
              <Logo className="size-10" />
              <span className="text-xl font-bold tracking-tight">Sitare</span>
            </Link>
            <h1 className="text-[34px] font-semibold leading-tight tracking-tight">{t("login.welcome")}</h1>
            <p className="text-base text-muted-foreground">{t("login.tagline")}</p>
            <LanguageSwitcher className="mt-3 h-10 rounded-full px-4 text-sm" />
            {error && (
              <div role="alert" className="mt-4 w-full rounded-2xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                {error === "google_unavailable" ? t("login.errorGoogle") : t("login.errorCallback")}
              </div>
            )}
          </div>

          <Tabs defaultValue="signin" className="w-full gap-5">
            <TabsList className="grid h-12 w-full grid-cols-2 rounded-full p-1">
              <TabsTrigger value="signin" className="rounded-full text-[15px] data-active:bg-card data-active:font-semibold data-active:text-primary">{t("login.tabSignIn")}</TabsTrigger>
              <TabsTrigger value="signup" className="rounded-full text-[15px] data-active:bg-card data-active:font-semibold data-active:text-primary">{t("login.tabSignUp")}</TabsTrigger>
            </TabsList>

            <div>
              <TabsContent value="signin" className="mt-0 space-y-5">
                <form action={signInFormAction} className="space-y-4">
                  {signInState?.error && (
                    <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                      {signInState.error}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="signin-email" className="text-sm font-semibold">{t("login.email")}</Label>
                    <div className="relative">
                      <Mail className="absolute left-4 top-[17px] size-5 text-muted-foreground" />
                      <Input
                        id="signin-email"
                        name="email"
                        type="email"
                        placeholder="you@example.com"
                        required
                        className="h-[54px] rounded-2xl pl-11 text-base"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="signin-password" className="text-sm font-semibold">{t("login.password")}</Label>
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-4 top-[17px] size-5 text-muted-foreground" />
                      <Input
                        id="signin-password"
                        name="password"
                        type="password"
                        placeholder="••••••••"
                        required
                        className="h-[54px] rounded-2xl pl-11 text-base"
                      />
                    </div>
                  </div>

                  <Button type="submit" className="h-14 w-full rounded-full text-base font-semibold shadow-lg shadow-primary/25" disabled={isSignInPending}>
                    {isSignInPending ? t("login.signingIn") : t("login.signIn")}
                  </Button>
                </form>

                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="h-px flex-1 bg-border" /> {t("login.or")} <span className="h-px flex-1 bg-border" />
                </div>
                {googleEnabled && (
                  <form action={signInWithGoogleAction}>
                    <Button type="submit" variant="outline" className="h-14 w-full rounded-full text-base font-semibold">
                      {t("login.google")}
                    </Button>
                  </form>
                )}
                <form action={magicFormAction} className="space-y-3">
                  {magicState?.error && <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{magicState.error}</div>}
                  {magicState?.success && <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-600 dark:text-emerald-400">{t("login.magicSent")}</div>}
                  <Input name="email" type="email" placeholder="you@example.com" required aria-label={t("login.email")} className="h-[54px] rounded-2xl px-4 text-base" />
                  <Button type="submit" variant="outline" className="h-14 w-full rounded-full text-base font-semibold" disabled={isMagicPending}>
                    {isMagicPending ? t("login.magicSending") : t("login.magic")}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="signup" className="mt-0 space-y-5">
                <form action={signUpFormAction} className="space-y-4">
                  {signUpState?.error && (
                    <div
                      className={`rounded-2xl border p-3 text-sm ${
                        signUpState.success
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "border-destructive/30 bg-destructive/10 text-destructive"
                      }`}
                    >
                      {signUpState.error}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="signup-name" className="text-sm font-semibold">{t("login.fullName")}</Label>
                    <div className="relative">
                      <UserIcon className="absolute left-4 top-[17px] size-5 text-muted-foreground" />
                      <Input
                        id="signup-name"
                        name="fullName"
                        type="text"
                        placeholder={t("login.fullNamePlaceholder")}
                        required
                        className="h-[54px] rounded-2xl pl-11 text-base"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="signup-email" className="text-sm font-semibold">{t("login.email")}</Label>
                    <div className="relative">
                      <Mail className="absolute left-4 top-[17px] size-5 text-muted-foreground" />
                      <Input
                        id="signup-email"
                        name="email"
                        type="email"
                        placeholder="you@example.com"
                        required
                        className="h-[54px] rounded-2xl pl-11 text-base"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="signup-password" className="text-sm font-semibold">{t("login.password")}</Label>
                    <div className="relative">
                      <Lock className="absolute left-4 top-[17px] size-5 text-muted-foreground" />
                      <Input
                        id="signup-password"
                        name="password"
                        type="password"
                        placeholder={t("login.passwordHint")}
                        minLength={6}
                        required
                        className="h-[54px] rounded-2xl pl-11 text-base"
                      />
                    </div>
                  </div>

                  <Button type="submit" className="h-14 w-full rounded-full text-base font-semibold shadow-lg shadow-primary/25" disabled={isSignUpPending}>
                    {isSignUpPending ? t("login.creating") : t("login.createAccount")}
                  </Button>
                </form>
              </TabsContent>
            </div>

            <div className="flex flex-col gap-3 pt-2 text-center">
              <Button asChild variant="ghost" className="h-12 w-full gap-2 rounded-full text-[15px] font-semibold text-primary">
                <Link href="/demo">
                  <Sparkles className="size-4" />
                  {t("login.demo")}
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

/** Left half on large screens: what Sitare does, in one glance. Decorative, so hidden from assistive tech. */
function BrandPanel() {
  const t = useT();
  return (
    <aside aria-hidden className="relative hidden w-[46%] max-w-[640px] shrink-0 flex-col justify-between overflow-hidden bg-primary p-14 text-primary-foreground lg:flex">
      <div className="absolute -right-28 -top-28 size-[420px] rounded-full bg-primary-foreground/10" />
      <div className="absolute -bottom-24 -left-20 size-[300px] rounded-full bg-primary-foreground/10" />
      <div className="relative flex items-center gap-3">
        <Logo className="size-11" />
        <span className="text-2xl font-bold tracking-tight">Sitare</span>
      </div>
      <div className="relative max-w-[460px] space-y-5">
        <p className="text-[48px] font-semibold leading-[1.05] tracking-tight">{t("login.panelTitle")}</p>
        <p className="text-lg leading-relaxed opacity-80">{t("login.panelBody")}</p>
      </div>
      <div className="relative flex items-end gap-4">
        <div className="flex size-52 shrink-0 flex-col justify-between rounded-3xl bg-card p-5 text-card-foreground shadow-2xl">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-primary">{t("login.panelSampleLabel")}</span>
          <span className="text-xl font-semibold leading-tight tracking-tight">{t("login.panelSampleTitle")}</span>
          <span className="text-[11px] text-muted-foreground">{t("login.panelSampleFooter")}</span>
        </div>
        <div className="flex flex-col gap-2.5 pb-1">
          {(["panelChip1", "panelChip2", "panelChip3"] as const).map((k) => (
            <span key={k} className="rounded-full bg-primary-foreground/15 px-4 py-2.5 text-sm font-medium">
              {t(`login.${k}`)}
            </span>
          ))}
        </div>
      </div>
    </aside>
  );
}
