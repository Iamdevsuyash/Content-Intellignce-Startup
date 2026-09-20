import Link from "next/link";
import { Logo } from "@/components/shared/logo";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "#features" },
      { label: "How it works", href: "#how-it-works" },
      { label: "Industries", href: "#industries" },
      { label: "Dashboard preview", href: "#preview" },
    ],
  },
  {
    title: "Platform",
    links: [
      { label: "Overview", href: "/dashboard" },
      { label: "Trends", href: "/trends" },
      { label: "Predict performance", href: "/predict" },
      { label: "AI Strategist", href: "/strategist" },
    ],
  },
  {
    title: "Get started",
    links: [
      { label: "Try demo", href: "/demo" },
      { label: "Sign in", href: "/login" },
      { label: "Settings & AI provider", href: "/settings" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Link href="/" className="flex items-center gap-2.5" aria-label="Sitare home">
              <Logo className="size-8" />
              <div className="leading-tight">
                <div className="text-[15px] font-semibold tracking-tight">Sitare</div>
                <div className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">Content Intelligence</div>
              </div>
            </Link>
            <p className="mt-4 max-w-xs text-sm text-muted-foreground">Know what content will work before you post.</p>
          </div>
          {COLUMNS.map((c) => (
            <div key={c.title}>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{c.title}</div>
              <ul className="mt-3 space-y-2">
                {c.links.map((l) => (
                  <li key={l.label}>
                    {l.href.startsWith("#") ? (
                      <a href={l.href} className="text-sm text-foreground/80 transition-colors hover:text-foreground">
                        {l.label}
                      </a>
                    ) : (
                      <Link href={l.href} className="text-sm text-foreground/80 transition-colors hover:text-foreground">
                        {l.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} Sitare. All rights reserved.</span>
          <span>Social Media Analytics · AI Content Strategist · Trend Intelligence · Performance Prediction</span>
        </div>
      </div>
    </footer>
  );
}
