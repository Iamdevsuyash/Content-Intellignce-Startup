"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { THEME_COOKIE } from "@/lib/theme/brand-theme";

const subscribe = (notify: () => void) => {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
};
const isDark = () => document.documentElement.classList.contains("dark");

/** Light/dark switch. The choice is kept in a cookie so the server renders the same theme next time. */
export function ThemeToggle({ className }: { className?: string }) {
  const t = useT();
  const dark = useSyncExternalStore(subscribe, isDark, () => true);

  const toggle = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; SameSite=Lax`;
  };

  const label = dark ? t("workspace.lightMode") : t("workspace.darkMode");
  return (
    <Button variant="ghost" size="icon" className={className} onClick={toggle} aria-label={label} title={label}>
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </Button>
  );
}
