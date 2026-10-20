"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { SectionCard } from "@/components/shared/section-card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const THEME_KEY = "sitare.theme";

export function AppearanceSettings() {
  const [dark, setDark] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const stored = window.localStorage.getItem(THEME_KEY);
        const isDark = stored ? stored === "dark" : document.documentElement.classList.contains("dark");
        setDark(isDark);
        document.documentElement.classList.toggle("dark", isDark);
      } catch {
        /* ignore */
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const toggle = (next: boolean) => {
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      window.localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      /* ignore */
    }
  };

  return (
    <SectionCard title="Appearance" description="NexoraLabsAI is designed dark-first; a light theme is available.">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-surface p-2 text-muted-foreground">{dark ? <Moon className="size-4" /> : <Sun className="size-4" />}</span>
          <div>
            <Label htmlFor="theme-switch" className="text-sm">
              Dark mode
            </Label>
            <p className="text-xs text-muted-foreground">Currently {dark ? "dark" : "light"}. Saved in this browser.</p>
          </div>
        </div>
        <Switch id="theme-switch" checked={dark} onCheckedChange={toggle} />
      </div>
    </SectionCard>
  );
}
