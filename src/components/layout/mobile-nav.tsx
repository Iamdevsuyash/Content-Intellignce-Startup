"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS } from "@/lib/navigation";
import type { NavKey } from "@/lib/nav-keys";
import { cn } from "@/lib/utils";
import { useNavLabel } from "./identity-context";

/** The few places an owner on a phone goes to most, in reach of the thumb. */
const MOBILE_KEYS: NavKey[] = ["dashboard", "ideas", "generator", "assets", "settings"];

export function MobileNav() {
  const pathname = usePathname();
  const navLabel = useNavLabel();
  const items = NAV_ITEMS.filter((i) => MOBILE_KEYS.includes(i.key));
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 flex rounded-t-3xl border-t border-border bg-background/95 px-2 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.15)] backdrop-blur-md lg:hidden"
      aria-label="Main"
    >
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn("flex min-w-0 flex-1 flex-col items-center gap-1 px-1 py-2.5 text-xs font-medium transition-colors", active ? "text-primary" : "text-muted-foreground")}
          >
            <span className={cn("flex h-8 w-14 items-center justify-center rounded-full transition-colors", active && "bg-primary/12")}>
              <Icon className="size-5" />
            </span>
            <span className="w-full truncate text-center">{navLabel(item.key)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
