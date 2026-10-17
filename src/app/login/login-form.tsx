"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ArrowRight, BarChart3, Eye, EyeOff, Heart, Lock, LogIn, Mail, PenLine, Sparkles, User as UserIcon, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { sendMagicLinkAction, signInAction, signInWithGoogleAction, signUpAction, type AuthActionResult } from "@/lib/auth/actions";
import { useT } from "@/lib/i18n/client";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const initialState: AuthActionResult = {};

type Mode = "signin" | "signup" | "link" | "reset";

const FIELD = "h-14 rounded-full border-[1.5px] bg-card pl-12 pr-5 text-base shadow-xs";
const ICON = "pointer-events-none absolute left-4.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground";

export function LoginForm({ googleEnabled, error }: { googleEnabled: boolean; /** `?error=` from a failed Google or email-link sign-in. */ error?: string }) {
  const t = useT();
  const [mode, setMode] = useState<Mode>("signin");
  const [showPassword, setShowPassword] = useState(false);
  const [signInState, signInFormAction, isSignInPending] = useActionState(signInAction, initialState);
  const [signUpState, signUpFormAction, isSignUpPending] = useActionState(signUpAction, initialState);
  const [magicState, magicFormAction, isMagicPending] = useActionState(sendMagicLinkAction, initialState);

  const [resetState, setResetState] = useState<AuthActionResult>({});
  const [isResetPending, setIsResetPending] = useState(false);

  // Runs in the browser on purpose: the reset link uses PKCE, and only the browser client writes the
  // code-verifier cookie that /auth/callback needs. A server action never sets it, so the link would fail.
  const requestReset = async (formData: FormData) => {
    const email = String(formData.get("email") ?? "").trim();
    if (!email) return setResetState({ error: "Email is required" });
    setIsResetPending(true);
    const { error } = await createClient().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/callback?next=/reset-password` });
    setIsResetPending(false);
    // Only a rate limit is worth showing; anything else stays silent so we never reveal whether an account exists.
    setResetState(error && error.status === 429 ? { error: error.message } : { success: true });
  };

  const switchTo = (next: Mode) => {
    setMode(next);
    setShowPassword(false);
  };
  const heading = mode === "signup" ? t("login.createTitle") : mode === "link" ? t("login.linkTitle") : mode === "reset" ? t("login.resetTitle") : t("login.welcome");
  const subheading = mode === "signup" ? t("login.createSubtitle") : mode === "link" ? t("login.linkSubtitle") : mode === "reset" ? t("login.resetSubtitle") : t("login.tagline");

  return (
    <div className="flex min-h-dvh bg-card">
      <BrandPanel />

      <div className="flex min-h-dvh flex-1 flex-col px-5 py-6 sm:px-10 lg:px-14">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2 lg:hidden" aria-label="Sitare">
              <SparkMark className="size-8" />
              <span className="text-xl font-bold tracking-tight">Sitare</span>
            </Link>
            <LanguageSwitcher />
          </div>
          <p className="text-sm text-muted-foreground">
            {mode === "signup" ? t("login.haveAccount") : t("login.newHere")}{" "}
            <button type="button" onClick={() => switchTo(mode === "signup" ? "signin" : "signup")} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
              {mode === "signup" ? t("login.signInLink") : t("login.createLink")} <ArrowRight className="size-4" />
            </button>
          </p>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[480px] space-y-8">
            <div className="space-y-2.5">
              <h1 className="text-[40px] font-bold leading-[1.1] tracking-tight text-foreground">{heading}</h1>
              <p className="text-lg text-muted-foreground">{subheading}</p>
            </div>

            {error && (
              <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive">
                {error === "google_unavailable" ? t("login.errorGoogle") : t("login.errorCallback")}
              </div>
            )}

            {mode === "signin" && (
              <div className="space-y-6">
                <form action={signInFormAction} className="space-y-5">
                  {signInState?.error && <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive">{signInState.error}</div>}

                  <div className="space-y-2.5">
                    <Label htmlFor="signin-email" className="text-base font-semibold">{t("login.email")}</Label>
                    <div className="relative">
                      <Mail className={ICON} />
                      <Input id="signin-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required className={FIELD} />
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <Label htmlFor="signin-password" className="text-base font-semibold">{t("login.password")}</Label>
                    <PasswordField id="signin-password" show={showPassword} onToggle={() => setShowPassword((s) => !s)} placeholder={t("login.passwordPlaceholder")} autoComplete="current-password" />
                  </div>

                  <div className="flex justify-end">
                    <button type="button" onClick={() => switchTo("reset")} className="text-[15px] font-semibold text-primary hover:underline">
                      {t("login.forgot")}
                    </button>
                  </div>

                  <Button type="submit" className="h-14 w-full gap-2.5 rounded-full text-base font-semibold shadow-lg shadow-primary/30" disabled={isSignInPending}>
                    <LogIn className="size-5" />
                    {isSignInPending ? t("login.signingIn") : t("login.signIn")}
                  </Button>
                </form>

                {googleEnabled && (
                  <>
                    <Divider label={t("login.or")} />
                    <form action={signInWithGoogleAction}>
                      <Button type="submit" variant="outline" className="h-14 w-full gap-3 rounded-full border-[1.5px] text-base font-semibold">
                        <GoogleG className="size-5" />
                        {t("login.google")}
                      </Button>
                    </form>
                  </>
                )}
              </div>
            )}

            {mode === "signup" && (
              <form action={signUpFormAction} className="space-y-5">
                {signUpState?.error && (
                  <div
                    className={cn(
                      "rounded-2xl border p-3.5 text-sm",
                      signUpState.success ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border-destructive/30 bg-destructive/10 text-destructive",
                    )}
                  >
                    {signUpState.error}
                  </div>
                )}

                <div className="space-y-2.5">
                  <Label htmlFor="signup-name" className="text-base font-semibold">{t("login.fullName")}</Label>
                  <div className="relative">
                    <UserIcon className={ICON} />
                    <Input id="signup-name" name="fullName" type="text" placeholder={t("login.fullNamePlaceholder")} autoComplete="name" required className={FIELD} />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <Label htmlFor="signup-email" className="text-base font-semibold">{t("login.email")}</Label>
                  <div className="relative">
                    <Mail className={ICON} />
                    <Input id="signup-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required className={FIELD} />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <Label htmlFor="signup-password" className="text-base font-semibold">{t("login.password")}</Label>
                  <PasswordField id="signup-password" show={showPassword} onToggle={() => setShowPassword((s) => !s)} placeholder={t("login.passwordHint")} autoComplete="new-password" minLength={6} />
                </div>

                <Button type="submit" className="h-14 w-full rounded-full text-base font-semibold shadow-lg shadow-primary/30" disabled={isSignUpPending}>
                  {isSignUpPending ? t("login.creating") : t("login.createAccount")}
                </Button>
              </form>
            )}

            {mode === "link" && (
              <form action={magicFormAction} className="space-y-5">
                {magicState?.error && <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive">{magicState.error}</div>}
                {magicState?.success && <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm text-emerald-600 dark:text-emerald-400">{t("login.magicSent")}</div>}

                <div className="space-y-2.5">
                  <Label htmlFor="link-email" className="text-base font-semibold">{t("login.email")}</Label>
                  <div className="relative">
                    <Mail className={ICON} />
                    <Input id="link-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required className={FIELD} />
                  </div>
                </div>

                <Button type="submit" className="h-14 w-full gap-2.5 rounded-full text-base font-semibold shadow-lg shadow-primary/30" disabled={isMagicPending}>
                  <Mail className="size-5" />
                  {isMagicPending ? t("login.magicSending") : t("login.magic")}
                </Button>
                <button type="button" onClick={() => switchTo("signin")} className="block w-full text-center text-[15px] font-semibold text-primary hover:underline">
                  {t("login.backToSignIn")}
                </button>
              </form>
            )}

            {mode === "reset" && (
              <form action={requestReset} className="space-y-5">
                {resetState?.error && <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive">{resetState.error}</div>}
                {resetState?.success && <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm text-emerald-600 dark:text-emerald-400">{t("login.resetSent")}</div>}

                <div className="space-y-2.5">
                  <Label htmlFor="reset-email" className="text-base font-semibold">{t("login.email")}</Label>
                  <div className="relative">
                    <Mail className={ICON} />
                    <Input id="reset-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required className={FIELD} />
                  </div>
                </div>

                <Button type="submit" className="h-14 w-full gap-2.5 rounded-full text-base font-semibold shadow-lg shadow-primary/30" disabled={isResetPending}>
                  <Mail className="size-5" />
                  {isResetPending ? t("login.magicSending") : t("login.resetSend")}
                </Button>
                <button type="button" onClick={() => switchTo("signin")} className="block w-full text-center text-[15px] font-semibold text-primary hover:underline">
                  {t("login.backToSignIn")}
                </button>
              </form>
            )}

            {mode !== "link" && mode !== "reset" && (
              <p className="text-center text-[15px] text-muted-foreground">
                {mode === "signup" ? t("login.haveAccount") : t("login.noAccountQ")}{" "}
                <button type="button" onClick={() => switchTo(mode === "signup" ? "signin" : "signup")} className="font-semibold text-primary hover:underline">
                  {mode === "signup" ? t("login.signInLink") : t("login.createOne")}
                </button>
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-center">
          <Button asChild variant="ghost" className="h-11 gap-2 rounded-full px-5 text-[15px] font-semibold text-primary">
            <Link href="/demo">
              <Sparkles className="size-4" />
              {t("login.demo")}
              <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

function PasswordField({ id, show, onToggle, placeholder, autoComplete, minLength }: { id: string; show: boolean; onToggle: () => void; placeholder: string; autoComplete: string; minLength?: number }) {
  const t = useT();
  return (
    <div className="relative">
      <Lock className={ICON} />
      <Input id={id} name="password" type={show ? "text" : "password"} placeholder={placeholder} autoComplete={autoComplete} minLength={minLength} required className={cn(FIELD, "pr-14")} />
      <button
        type="button"
        onClick={onToggle}
        aria-label={show ? t("login.hidePassword") : t("login.showPassword")}
        aria-pressed={show}
        className="absolute right-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
      </button>
    </div>
  );
}

function Divider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-4 text-[15px] text-muted-foreground">
      <span className="h-px flex-1 bg-border" /> {label} <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function GoogleG({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5Z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.5 5.8c4.4-4.1 7-10.1 7-17.5Z" />
      <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1Z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48Z" />
    </svg>
  );
}

/** The four-point star on its own, without the tile behind it. */
function SparkMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("text-primary", className)} aria-hidden>
      <path d="M11 2c.7 5.2 3.8 8.3 9 9-5.2.7-8.3 3.8-9 9-.7-5.2-3.8-8.3-9-9 5.2-.7 8.3-3.8 9-9Z" fill="currentColor" />
      <path d="M19.5 2.5c.2 1.4 1 2.2 2.4 2.4-1.4.2-2.2 1-2.4 2.4-.2-1.4-1-2.2-2.4-2.4 1.4-.2 2.2-1 2.4-2.4Z" fill="currentColor" />
    </svg>
  );
}

/** Left side on large screens: what Sitare does, in one glance. Decorative, so hidden from assistive tech. */
function BrandPanel() {
  const t = useT();
  const features = [
    { icon: PenLine, title: t("login.feat1Title"), body: t("login.feat1Body") },
    { icon: BarChart3, title: t("login.feat2Title"), body: t("login.feat2Body") },
    { icon: Heart, title: t("login.feat3Title"), body: t("login.feat3Body") },
  ];
  return (
    <aside aria-hidden className="relative hidden w-[58%] shrink-0 flex-col overflow-hidden bg-card px-14 py-12 lg:flex xl:px-20">
      <div className="relative flex items-center gap-3">
        <SparkMark className="size-11" />
        <span className="text-[34px] font-bold leading-none tracking-tight text-foreground">Sitare</span>
      </div>

      <div className="relative z-10 mt-14 max-w-[440px] min-[1500px]:max-w-[520px] xl:mt-20">
        <h2 className="text-[clamp(36px,3.5vw,58px)] font-bold leading-[1.08] tracking-tight text-foreground">
          {t("login.panelLead")}{" "}
          <span className="relative inline-block text-primary">
            {t("login.panelAccent")}
            <svg viewBox="0 0 220 14" preserveAspectRatio="none" className="absolute -bottom-3 left-0 h-3 w-full text-primary" fill="none">
              <path d="M2 10C40 3 120 1 218 6" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
            </svg>
          </span>
        </h2>
        <p className="mt-9 text-lg leading-relaxed text-muted-foreground">{t("login.panelBody")}</p>

        <ul className="mt-9 space-y-5">
          {features.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex items-center gap-4">
              <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Icon className="size-6" />
              </span>
              <span>
                <span className="block text-base font-semibold text-foreground">{title}</span>
                <span className="block max-w-[300px] text-[15px] leading-snug text-muted-foreground">{body}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="relative z-10 mt-auto flex items-center gap-2 pt-10 text-xl font-medium italic text-primary">
        {t("login.panelTagline")} <Sparkles className="size-5" />
      </div>

      <DeskScene />
    </aside>
  );
}

/**
 * The reference's desk: a laptop showing a finished post, a mug, a plant, a notebook and pen, and two
 * floating step cards. Drawn at 520×600 and scaled down on smaller screens; hidden when there is no room.
 */
function DeskScene() {
  const t = useT();
  return (
    <div className="pointer-events-none absolute bottom-6 right-0 hidden origin-bottom-right scale-[0.55] min-[1200px]:block min-[1366px]:scale-[0.68] min-[1536px]:scale-[0.8] min-[1700px]:scale-100">
      <div className="relative h-[600px] w-[520px]">
        {/* floating step cards and the dotted arrow between them */}
        <div className="absolute left-[34px] top-[18px] flex items-center gap-3 rounded-2xl bg-card px-4 py-3 shadow-xl shadow-primary/15">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <PenLine className="size-5" />
          </span>
          <span className="text-[15px] font-medium leading-tight text-foreground">{t("login.mockCreate")}</span>
        </div>
        <div className="absolute right-[6px] top-[78px] flex items-center gap-3 rounded-2xl bg-card px-4 py-3 shadow-xl shadow-primary/15">
          <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <UserRound className="size-5" />
          </span>
          <span className="text-[15px] font-medium leading-tight text-foreground">{t("login.mockDetails")}</span>
        </div>
        <svg viewBox="0 0 60 50" className="absolute left-[92px] top-[96px] h-14 w-16 text-primary" fill="none">
          <path d="M6 6C18 4 22 16 16 24c-6 8-1 16 12 18 6 1 12-1 17-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="1 5" />
          <path d="M40 30l6 7-9 3" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>

        {/* plant, behind the laptop on the right */}
        <svg viewBox="0 0 90 190" className="absolute bottom-[96px] right-[-4px] h-[190px] w-[90px]" aria-hidden>
          <g fill="#4f9f63">
            <path d="M44 190C40 140 20 110 6 70c20 12 34 34 38 62 0-30 6-62 24-96-4 40-8 74-4 154Z" />
            <path d="M46 190c4-34 22-60 42-72-10 22-24 40-28 72Z" fill="#3c8a52" />
            <path d="M42 190C36 160 22 150 8 150c14-4 28 6 36 40Z" fill="#6bb77c" />
          </g>
          <path d="M20 190h50l-6 0c-2 0-3 0-3 0H29c-2 0-3 0-3 0Z" fill="#e9e6f5" />
        </svg>
        <div className="absolute bottom-[78px] right-[6px] h-[34px] w-[64px] rounded-b-2xl rounded-t-md bg-gradient-to-b from-[#f1eefb] to-[#d9d3f0] shadow-md" />

        {/* laptop */}
        <div className="absolute bottom-[70px] left-[52px] w-[400px]">
          <div className="rounded-t-[20px] border-[9px] border-b-0 border-[#2a2d3a] bg-white shadow-2xl shadow-primary/25">
            <div className="flex aspect-[16/10.4] overflow-hidden rounded-t-[11px] bg-[#f7f6fd]">
              <div className="w-[22%] shrink-0 space-y-2.5 border-r border-[#ebe8f7] bg-white p-3">
                <span className="block h-2.5 w-10 rounded-full bg-primary/70" />
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className={cn("block h-2 rounded-full", i === 0 ? "w-full bg-primary/25" : "w-4/5 bg-[#e6e3f4]")} />
                ))}
              </div>
              <div className="flex flex-1 items-center justify-center gap-3 p-4">
                <div className="w-[62%] rounded-xl bg-white p-2.5 shadow-md shadow-primary/10">
                  <svg viewBox="0 0 200 120" className="w-full rounded-lg" aria-hidden>
                    <defs>
                      <linearGradient id="mock-sky" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#f6c2a6" />
                        <stop offset="0.55" stopColor="#b9a6f3" />
                        <stop offset="1" stopColor="#7f6be0" />
                      </linearGradient>
                    </defs>
                    <rect width="200" height="120" fill="url(#mock-sky)" />
                    <circle cx="52" cy="38" r="15" fill="#fde2b8" opacity="0.9" />
                    <path d="M0 96 56 52l30 32 34-44 80 62v18H0Z" fill="#5b45b8" opacity="0.85" />
                    <path d="M0 108 70 72l40 30 40-24 50 34v8H0Z" fill="#3e2c8f" />
                  </svg>
                  <span className="mt-2 block h-2 w-4/5 rounded-full bg-[#e6e3f4]" />
                  <span className="mt-1.5 block h-2 w-3/5 rounded-full bg-[#eeecf8]" />
                  <div className="mt-2.5 flex gap-1.5">
                    {["#4f6bed", "#e1306c", "#25d366", "#f59e0b", "#7c5cff"].map((c) => (
                      <span key={c} className="size-3.5 rounded-full" style={{ background: c }} />
                    ))}
                  </div>
                </div>
                <div className="w-[26%] space-y-2 rounded-xl bg-white p-2.5 shadow-sm">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span key={i} className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-primary/40" />
                      <span className="h-1.5 flex-1 rounded-full bg-[#e6e3f4]" />
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="relative -mx-[6%] h-4 rounded-b-[30px] bg-gradient-to-b from-[#e2e3ea] to-[#b6b9c6] shadow-lg">
            <span className="absolute left-1/2 top-0 h-1.5 w-24 -translate-x-1/2 rounded-b-xl bg-[#a4a7b6]" />
          </div>
        </div>

        {/* mug, on the left of the laptop */}
        <div className="absolute bottom-[66px] left-[-8px] h-[96px] w-[92px]">
          <span className="absolute right-[-18px] top-[20px] size-[44px] rounded-full border-[7px] border-[#eceaf6]" />
          <span className="absolute inset-x-0 bottom-0 top-[6px] rounded-b-[34px] rounded-t-md bg-gradient-to-r from-[#ffffff] via-[#f3f1fb] to-[#dcd7ee] shadow-lg" />
          <span className="absolute inset-x-0 top-0 h-[14px] rounded-[50%] bg-[#ebe8f6]" />
        </div>

        {/* notebook and pen, in front */}
        <div className="absolute bottom-[8px] left-[120px] h-[74px] w-[190px] -rotate-6 rounded-lg bg-white shadow-xl shadow-primary/15 ring-1 ring-[#eceaf6]">
          <span className="absolute inset-y-2 left-2 flex flex-col justify-between">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className="size-2 rounded-full bg-[#cfcbe2]" />
            ))}
          </span>
          {[0, 1, 2].map((i) => (
            <span key={i} className="absolute left-8 h-1.5 rounded-full bg-[#eeecf8]" style={{ top: 16 + i * 16, width: 120 - i * 24 }} />
          ))}
        </div>
        <span className="absolute bottom-[52px] left-[216px] h-[8px] w-[118px] -rotate-[24deg] rounded-full bg-gradient-to-r from-[#23252f] via-[#3a3d4b] to-[#23252f] shadow-md" />
      </div>
    </div>
  );
}
