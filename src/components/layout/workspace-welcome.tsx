import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import { BusinessMark } from "@/components/theme/business-mark";
import { getT } from "@/lib/i18n/server";
import { dayPart, profileGaps, workspaceIdentity } from "@/lib/theme/identity";
import type { Workspace } from "@/lib/types";

/**
 * The top of the home screen: the business's own mark and name, a greeting to its owner, and the one
 * thing most worth adding to the profile next. This is what makes the workspace read as theirs.
 */
export async function WorkspaceWelcome({ workspace, canEdit }: { workspace: Workspace; canEdit: boolean }) {
  const { t, locale } = await getT();
  const identity = workspaceIdentity(workspace, locale);
  const greeting = t(`workspace.${dayPart(new Date(), workspace.timezone)}`);
  const gap = canEdit ? profileGaps(workspace)[0] : undefined;

  return (
    <section className="mb-6 overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-primary/12 via-card to-card">
      <div className="flex items-center gap-4 p-4 sm:p-5">
        <BusinessMark name={identity.name} initials={identity.initials} logoAssetId={identity.logoAssetId} size={56} className="shadow-sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-muted-foreground">{identity.owner ? `${greeting}, ${identity.owner}` : greeting}</p>
          <h2 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{identity.name}</h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
            <span>{identity.kind}</span>
            {identity.place && (
              <>
                <span aria-hidden>·</span>
                <MapPin className="size-3.5 shrink-0" aria-hidden />
                <span>{identity.place}</span>
              </>
            )}
          </p>
        </div>
      </div>
      {gap && (
        <Link
          href="/settings"
          className="flex items-center justify-between gap-3 border-t border-border/70 bg-primary/5 px-4 py-2.5 text-sm transition-colors hover:bg-primary/10 sm:px-5"
        >
          <span className="min-w-0">{t(`workspace.gap${gap.charAt(0).toUpperCase()}${gap.slice(1)}` as "workspace.gapLogo")}</span>
          <span className="flex shrink-0 items-center gap-1 font-medium text-primary">
            {t("workspace.gapAction")} <ArrowRight className="size-4" />
          </span>
        </Link>
      )}
    </section>
  );
}
