import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n";

const COLUMNS: { title: MessageKey; links: { label: MessageKey; href: string }[] }[] = [
  {
    title: "landing.footer.product",
    links: [
      { label: "landing.nav.features", href: "#features" },
      { label: "landing.nav.compare", href: "#comparison" },
      { label: "landing.nav.how", href: "#how-it-works" },
      { label: "landing.nav.industries", href: "#industries" },
    ],
  },
  {
    title: "landing.footer.platform",
    links: [
      { label: "landing.footer.contentIdeas", href: "/ideas" },
      { label: "landing.footer.aiGenerator", href: "/generator" },
      { label: "landing.footer.brandAssets", href: "/assets" },
    ],
  },
  {
    title: "landing.footer.getStarted",
    links: [
      { label: "landing.footer.tryDemo", href: "/demo" },
      { label: "landing.nav.signIn", href: "/login" },
      { label: "landing.footer.settings", href: "/settings" },
    ],
  },
];

export async function Footer() {
  const { t } = await getT();
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Link href="/" className="flex items-center gap-2.5" aria-label={t("landing.nav.home")}>
              <Logo className="size-8" />
              <div className="leading-tight">
                <div className="font-heading text-lg font-bold tracking-tight">NexoraLabsAI</div>
                <div className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">{t("landing.footer.contentIntelligence")}</div>
              </div>
            </Link>
            <p className="mt-4 max-w-xs text-sm text-muted-foreground">{t("landing.footer.tagline")}</p>
          </div>
          {COLUMNS.map((c) => (
            <div key={c.title}>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t(c.title)}</div>
              <ul className="mt-3 space-y-2">
                {c.links.map((l) => (
                  <li key={l.href}>
                    {l.href.startsWith("#") ? (
                      <a href={l.href} className="text-sm text-foreground/80 transition-colors hover:text-foreground">
                        {t(l.label)}
                      </a>
                    ) : (
                      <Link href={l.href} className="text-sm text-foreground/80 transition-colors hover:text-foreground">
                        {t(l.label)}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>{t("landing.footer.rights", { year: new Date().getFullYear() })}</span>
          <span>{t("landing.footer.strap")}</span>
        </div>
      </div>
    </footer>
  );
}
