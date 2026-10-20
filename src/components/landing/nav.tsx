"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { AnimatedBrandName } from "@/components/shared/animated-brand-name";
import { Logo } from "@/components/shared/logo";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const LINKS: { label: MessageKey; href: string }[] = [
  { label: "landing.nav.features", href: "#features" },
  { label: "landing.nav.compare", href: "#comparison" },
  { label: "landing.nav.how", href: "#how-it-works" },
  { label: "landing.nav.industries", href: "#industries" },
];

export function LandingNav() {
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={cn("fixed inset-x-0 top-0 z-50 transition-colors", scrolled || open ? "border-b border-border bg-background/80 backdrop-blur-md" : "border-b border-transparent")}>
      <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label={t("landing.nav.home")}>
          <Logo className="size-8" />
          <AnimatedBrandName className="font-heading text-lg font-bold tracking-tight" />
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
              {t(l.label)}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <LanguageSwitcher />
          <Button asChild variant="ghost">
            <Link href="/login">{t("landing.nav.signIn")}</Link>
          </Button>
          <Button asChild>
            <Link href="/demo">
              {t("landing.nav.tryDemo")}
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        </div>

        <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setOpen((o) => !o)} aria-label={open ? t("landing.nav.closeMenu") : t("landing.nav.openMenu")} aria-expanded={open}>
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </Button>
      </div>

      {open && (
        <div className="border-t border-border bg-background px-4 py-3 md:hidden">
          <nav className="flex flex-col" aria-label="Mobile">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground">
                {t(l.label)}
              </a>
            ))}
          </nav>
          <div className="mt-3 flex gap-2">
            <Button asChild variant="outline" className="flex-1">
              <Link href="/login">{t("landing.nav.signIn")}</Link>
            </Button>
            <Button asChild className="flex-1">
              <Link href="/demo">{t("landing.nav.tryDemo")}</Link>
            </Button>
            <LanguageSwitcher />
          </div>
        </div>
      )}
    </header>
  );
}
