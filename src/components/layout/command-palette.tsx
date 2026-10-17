"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CornerDownLeft } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FEATURES, type FeatureKey } from "@/lib/features";
import { useT } from "@/lib/i18n/client";
import { NAV_ITEMS, navMessageKeys } from "@/lib/navigation";
import { useNavLabel } from "./identity-context";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ALL_QUICK_ACTIONS: { label: string; href: string; hint: string; feature?: FeatureKey }[] = [
  { label: "Create a branded post", href: "/generator", hint: "Create Post" },
  { label: "Write a reel script", href: "/generator?contentType=reel", hint: "Create Post" },
  { label: "Predict an idea's performance", href: "/predict", hint: "Predictor", feature: "predict" },
  { label: "Generate 30-day content strategy", href: "/calendar?generate=1", hint: "Calendar", feature: "calendar" },
  { label: "What should I post this week?", href: "/strategist?q=What%20should%20I%20post%20this%20week%3F", hint: "Strategist", feature: "strategist" },
];

const QUICK_ACTIONS = ALL_QUICK_ACTIONS.filter((a) => !a.feature || FEATURES[a.feature]);

export function CommandPalette({ open, onOpenChange }: Props) {
  const router = useRouter();
  const t = useT();
  const navLabel = useNavLabel();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pages = NAV_ITEMS.map((n) => ({ label: navLabel(n.key), href: n.href, hint: t(navMessageKeys(n.key).description) }));
    const all = [...QUICK_ACTIONS, ...pages];
    return q ? all.filter((i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q)) : all;
  }, [query, t, navLabel]);

  const close = () => {
    setQuery("");
    setIndex(0);
    onOpenChange(false);
  };

  const go = (href: string) => {
    close();
    router.push(href);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="top-[18%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl" showCloseButton={false}>
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, items.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter" && items[index]) {
              go(items[index].href);
            }
          }}
          placeholder="Search pages or actions…"
          className="h-14 w-full border-b border-border bg-transparent px-5 text-base outline-none placeholder:text-muted-foreground"
        />
        <ul className="max-h-80 overflow-y-auto p-2 scrollbar-thin">
          {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No matches</li>}
          {items.map((item, i) => (
            <li key={item.href + item.label}>
              <button
                type="button"
                onMouseEnter={() => setIndex(i)}
                onClick={() => go(item.href)}
                className={cn("flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px]", i === index ? "bg-accent text-accent-foreground" : "text-foreground/85")}
              >
                <ArrowRight className="size-3.5 text-muted-foreground" />
                <span className="flex-1 truncate">{item.label}</span>
                <span className="truncate text-xs text-muted-foreground">{item.hint}</span>
                {i === index && <CornerDownLeft className="size-3.5 text-muted-foreground" />}
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
