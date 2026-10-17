"use client";

import Link from "next/link";
import { LogIn, LogOut } from "lucide-react";
import { SectionCard } from "@/components/shared/section-card";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/auth/actions";
import { useT } from "@/lib/i18n/client";

const initialsOf = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

/** Who is signed in, the language of the app, and a clear way to sign out. */
export function AccountSettings({ name, email, role }: { name: string; email: string; role: string | null }) {
  const t = useT();
  const signedIn = Boolean(email || name);
  return (
    <SectionCard title={t("settings.account.title")} description={t("settings.account.description")}>
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Avatar className="size-14 border border-border">
            <AvatarFallback className="bg-accent text-lg font-semibold text-accent-foreground">{initialsOf(name || email || "?")}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="truncate text-base font-semibold">{name || t("settings.account.guest")}</div>
            {email && <div className="truncate text-sm text-muted-foreground">{email}</div>}
          </div>
          {role && (
            <Badge variant="secondary" className="capitalize">
              {role.toLowerCase()}
            </Badge>
          )}
        </div>

        <div className="flex items-center justify-between gap-4 rounded-2xl bg-muted/60 p-4">
          <div>
            <div className="text-[15px] font-semibold">{t("settings.account.language")}</div>
            <p className="text-sm text-muted-foreground">{t("settings.account.languageHint")}</p>
          </div>
          <LanguageSwitcher className="h-11 shrink-0 rounded-full bg-card px-5 text-sm text-foreground" />
        </div>

        {signedIn ? (
          <form action={signOutAction}>
            <Button type="submit" variant="outline" size="lg" className="gap-2 text-destructive hover:text-destructive">
              <LogOut className="size-4" /> {t("settings.account.signOut")}
            </Button>
          </form>
        ) : (
          <Button asChild size="lg" className="gap-2">
            <Link href="/login">
              <LogIn className="size-4" /> {t("settings.account.signIn")}
            </Link>
          </Button>
        )}
      </div>
    </SectionCard>
  );
}
