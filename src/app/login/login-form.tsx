"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowRight, Lock, Mail, Sparkles, User as UserIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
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
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link href="/" className="mb-4 flex items-center gap-2">
            <Logo className="size-10" />
            <span className="text-xl font-bold tracking-tight">NexoraLabsAI</span>
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">{t("login.welcome")}</h1>
          <p className="text-sm text-muted-foreground">{t("login.tagline")}</p>
          <LanguageSwitcher className="mt-3" />
          {error && (
            <div role="alert" className="mt-4 w-full rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              {error === "google_unavailable" ? t("login.errorGoogle") : t("login.errorCallback")}
            </div>
          )}
        </div>

        <Card className="border-border/60 shadow-lg">
          <Tabs defaultValue="signin" className="w-full">
            <CardHeader className="pb-4">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="signin">{t("login.tabSignIn")}</TabsTrigger>
                <TabsTrigger value="signup">{t("login.tabSignUp")}</TabsTrigger>
              </TabsList>
            </CardHeader>

            <CardContent>
              <TabsContent value="signin" className="mt-0 space-y-4">
                <form action={signInFormAction} className="space-y-4">
                  {signInState?.error && (
                    <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                      {signInState.error}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="signin-email">{t("login.email")}</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                      <Input
                        id="signin-email"
                        name="email"
                        type="email"
                        placeholder="you@example.com"
                        required
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="signin-password">{t("login.password")}</Label>
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                      <Input
                        id="signin-password"
                        name="password"
                        type="password"
                        placeholder="••••••••"
                        required
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <Button type="submit" className="w-full" disabled={isSignInPending}>
                    {isSignInPending ? t("login.signingIn") : t("login.signIn")}
                  </Button>
                </form>

                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="h-px flex-1 bg-border" /> {t("login.or")} <span className="h-px flex-1 bg-border" />
                </div>
                {googleEnabled && (
                  <form action={signInWithGoogleAction}>
                    <Button type="submit" variant="outline" className="w-full">
                      {t("login.google")}
                    </Button>
                  </form>
                )}
                <form action={magicFormAction} className="space-y-2">
                  {magicState?.error && <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">{magicState.error}</div>}
                  {magicState?.success && <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-600 dark:text-emerald-400">{t("login.magicSent")}</div>}
                  <Input name="email" type="email" placeholder="you@example.com" required aria-label={t("login.email")} />
                  <Button type="submit" variant="outline" className="w-full" disabled={isMagicPending}>
                    {isMagicPending ? t("login.magicSending") : t("login.magic")}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="signup" className="mt-0 space-y-4">
                <form action={signUpFormAction} className="space-y-4">
                  {signUpState?.error && (
                    <div
                      className={`rounded-md border p-3 text-xs ${
                        signUpState.success
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "border-destructive/30 bg-destructive/10 text-destructive"
                      }`}
                    >
                      {signUpState.error}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="signup-name">{t("login.fullName")}</Label>
                    <div className="relative">
                      <UserIcon className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                      <Input
                        id="signup-name"
                        name="fullName"
                        type="text"
                        placeholder={t("login.fullNamePlaceholder")}
                        required
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="signup-email">{t("login.email")}</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                      <Input
                        id="signup-email"
                        name="email"
                        type="email"
                        placeholder="you@example.com"
                        required
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="signup-password">{t("login.password")}</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                      <Input
                        id="signup-password"
                        name="password"
                        type="password"
                        placeholder={t("login.passwordHint")}
                        minLength={6}
                        required
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <Button type="submit" className="w-full" disabled={isSignUpPending}>
                    {isSignUpPending ? t("login.creating") : t("login.createAccount")}
                  </Button>
                </form>
              </TabsContent>
            </CardContent>

            <CardFooter className="flex flex-col gap-3 border-t border-border/40 pt-4 text-center">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>{t("login.noAccount")}</span>
              </div>
              <Button asChild variant="outline" size="sm" className="w-full gap-2">
                <Link href="/demo">
                  <Sparkles className="size-3.5 text-primary" />
                  {t("login.demo")}
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardFooter>
          </Tabs>
        </Card>
      </div>
    </div>
  );
}
