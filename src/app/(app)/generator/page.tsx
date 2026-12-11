import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { GeneratorWorkbench } from "@/components/generator/generator-workbench";
import { topicSuggestions } from "@/components/generator/post/model";
import { PostStudio } from "@/components/generator/post/post-studio";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireWorkspace } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { loadTrendBrief } from "@/lib/trends/brief";
import { failIfStale } from "@/lib/pipeline";
import { SCENE_ASSET_TYPES } from "@/lib/pipeline/schemas";
import { isSceneClip } from "@/lib/pipeline/stages/asset-selection";
import { getT } from "@/lib/i18n/server";
import { dayPart, profileGaps, themeColors, workspaceIdentity } from "@/lib/theme/identity";
import { getVertical, seasonalTopics } from "@/lib/verticals";
import { googleButtonFor } from "@/lib/google-post";
import { contentLanguageOf } from "@/lib/workspace/language";
import { describeVideoRenderer } from "@/lib/video";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("generator.title") };
}

/** Idea formats that need a filming script rather than a finished image. */
const SCRIPT_FORMATS = new Set(["reel", "video", "text"]);
/** Idea formats Sitare can make as a finished short video when a renderer is set up. */
const VIDEO_FORMATS = new Set(["reel", "video"]);

export default async function GeneratorPage({ searchParams }: { searchParams: Promise<{ topic?: string; contentType?: string; view?: string; post?: string; trend?: string }> }) {
  const ctx = await requireWorkspace();
  const { workspace } = ctx;
  if (!workspace) throw new Error("Workspace missing");
  const params = await searchParams;
  const { t, locale } = await getT();
  const pack = getVertical(workspace.industry);
  const lockedReason = ctx.mode === "demo" ? t("generator.lockedDemo") : ctx.role === "VIEWER" ? t("generator.lockedViewer") : undefined;

  const repo = await getRepository();
  const [generations, assets, videoRenderer, trend] = await Promise.all([
    repo.listGenerations(workspace.id, { limit: 30 }).then((list) => Promise.all(list.map((g) => failIfStale(g)))),
    repo.listAssets(workspace.id),
    describeVideoRenderer(),
    params.trend && params.topic ? loadTrendBrief(workspace.id, params.trend) : null,
  ]);
  const makeVideo = Boolean(params.contentType && VIDEO_FORMATS.has(params.contentType) && videoRenderer.available);
  // The reel-script tool is a separate screen: asked for by link, or what a reel idea needs when videos can't be made here.
  const script = params.view === "script" || Boolean(params.contentType && SCRIPT_FORMATS.has(params.contentType) && !makeVideo);

  if (script) {
    return (
      <>
        <PageHeader
          title={t("generator.scriptTitle")}
          description={t("generator.scriptDescription")}
          actions={
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link href="/generator">
                <ArrowLeft className="size-4" /> {t("generator.title")}
              </Link>
            </Button>
          }
        />
        <Suspense fallback={<ScriptFallback />}>
          <GeneratorWorkbench
            workspace={{
              name: workspace.name,
              industry: workspace.industry,
              location: workspace.location,
              platforms: workspace.platforms,
            }}
          />
        </Suspense>
      </>
    );
  }

  const photos = assets
    .filter((a) => (SCENE_ASSET_TYPES as readonly string[]).includes(a.type) || isSceneClip(a))
    .map((a) => ({ id: a.id, type: a.type, description: a.description, mimeType: a.mimeType, posterPath: a.posterPath, durationSec: a.durationSec }));
  const recentTopics = [...new Set(generations.map((g) => g.input.topic))].slice(0, 2);
  const identity = workspaceIdentity(workspace, locale);
  const hello = t(`workspace.${dayPart(new Date(), workspace.timezone)}`);
  const canEdit = ctx.mode === "authenticated" && ctx.role !== "VIEWER";
  const regulated = workspace.details.compliance.ruleset !== "none";
  const google = {
    button: googleButtonFor(workspace.industry, regulated),
    background: themeColors(workspace)[0] ?? "#ffffff",
    hasWebsite: Boolean(workspace.details.contact.website.trim()),
    regulated,
  };

  return (
    <>
      <PostStudio
        initialGenerations={generations}
        business={{ name: workspace.name, location: workspace.location, logoAssetId: workspace.brand.logoAssetId }}
        photos={photos}
        platforms={workspace.platforms}
        defaultTopic={params.topic ?? ""}
        initialPostId={params.post}
        suggestions={topicSuggestions(workspace.brand, recentTopics, 5, t("generator.form.ideaDifferent"))}
        greeting={identity.owner ? `${hello}, ${identity.owner}` : undefined}
        profileGap={canEdit ? (profileGaps(workspace)[0] ?? null) : null}
        video={{ available: videoRenderer.available }}
        defaultFormat={makeVideo ? "video" : "image_post"}
        postTypes={pack.postTypes.map((p) => ({ id: p.id, label: p.label[locale], starter: p.starter[locale], hint: p.hint[locale] }))}
        seasonal={seasonalTopics(workspace.industry, new Date(), 4).map((s) => s.topic[locale])}
        contentLanguage={contentLanguageOf(workspace.brand.language)}
        regulated={regulated}
        google={google}
        trend={trend ? { id: trend.id, name: trend.name } : null}
        lockedReason={lockedReason}
      />
      <p className="mt-16 text-center text-sm text-muted-foreground">
        {t("generator.scriptPrompt")}{" "}
        <Link href="/generator?view=script" className="font-medium text-primary hover:underline">
          {t("generator.scriptAction")}
        </Link>
      </p>
    </>
  );
}

/** Stand-in for the reel-script tool while it loads: its form on the left, the result on the right. */
function ScriptFallback() {
  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <div className="space-y-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
        <Skeleton className="h-10 w-full" />
      </div>
      <div className="space-y-4">
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    </div>
  );
}
