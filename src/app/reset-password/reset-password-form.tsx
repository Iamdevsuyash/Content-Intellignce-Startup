"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updatePasswordAction, type AuthActionResult } from "@/lib/auth/actions";
import { useT } from "@/lib/i18n/client";

const initialState: AuthActionResult = {};

const FIELD = "h-14 rounded-full border-[1.5px] bg-card pl-12 pr-14 text-base shadow-xs";
const ICON = "pointer-events-none absolute left-4.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground";

export function ResetPasswordForm() {
  const t = useT();
  const [state, formAction, isPending] = useActionState(updatePasswordAction, initialState);
  const [show, setShow] = useState(false);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-card px-5 py-10">
      <div className="w-full max-w-[480px] space-y-8">
        <div className="space-y-2.5">
          <h1 className="text-[40px] font-bold leading-[1.1] tracking-tight text-foreground">{t("login.resetNewTitle")}</h1>
          <p className="text-lg text-muted-foreground">{t("login.resetNewSubtitle")}</p>
        </div>

        <form action={formAction} className="space-y-5">
          {state?.error && <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive">{state.error}</div>}

          <div className="space-y-2.5">
            <Label htmlFor="new-password" className="text-base font-semibold">{t("login.newPassword")}</Label>
            <div className="relative">
              <Lock className={ICON} />
              <Input id="new-password" name="password" type={show ? "text" : "password"} placeholder={t("login.passwordHint")} autoComplete="new-password" minLength={6} required className={FIELD} />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? t("login.hidePassword") : t("login.showPassword")}
                aria-pressed={show}
                className="absolute right-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <Label htmlFor="confirm-password" className="text-base font-semibold">{t("login.confirmPassword")}</Label>
            <div className="relative">
              <Lock className={ICON} />
              <Input id="confirm-password" name="confirm" type={show ? "text" : "password"} placeholder={t("login.confirmPasswordPlaceholder")} autoComplete="new-password" minLength={6} required className={FIELD} />
            </div>
          </div>

          <Button type="submit" className="h-14 w-full rounded-full text-base font-semibold shadow-lg shadow-primary/30" disabled={isPending}>
            {isPending ? t("login.resetSaving") : t("login.resetSave")}
          </Button>
          <Link href="/login" className="block w-full text-center text-[15px] font-semibold text-primary hover:underline">
            {t("login.backToSignIn")}
          </Link>
        </form>
      </div>
    </div>
  );
}
