import { Suspense } from "react";
import type { Metadata } from "next";
import { Clapperboard, ImageIcon } from "lucide-react";
import { GeneratorWorkbench } from "@/components/generator/generator-workbench";
import { topicSuggestions } from "@/components/generator/post/model";
import { PostStudio } from "@/components/generator/post/post-studio";
import { WorkspaceWelcome } from "@/components/layout/workspace-welcome";
import { PageHeader } from "@/components/shared/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { requireWorkspace } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { failIfStale } from "@/lib/pipeline";
import { SCENE_ASSET_TYPES } from "@/lib/pipeline/schemas";
import { isSceneClip } from "@/lib/pipeline/stages/asset-selection";
import { describeSpeechConfig } from "@/lib/ai/speech";
import { getT } from "@/lib/i18n/server";
import { getVertical, seasonalTopics } from "@/lib/verticals";
import { contentLanguageOf } from "@/lib/workspace/language";
import { describeVideoRenderer } from "@/lib/video";
import GeneratorLoading from "./loading";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("generator.title") };
}

/** Idea formats that need a filming script rather than a finished image. */
const SCRIPT_FORMATS = new Set(["reel", "video", "text"]);
/** Idea formats Sitare can make as a finished short video when a renderer is set up. */
const VIDEO_FORMATS = new Set(["reel", "video"]);

export default async function GeneratorPage({ searchParams }: { searchParams: Promise<{ topic?: string; contentType?: string }> }) {
  const ctx = await requireWorkspace();
  const { workspace } = ctx;
  if (!workspace) throw new Error("Workspace missing");
  const params = await searchParams;
  const { t, locale } = await getT();
  const pack = getVertical(workspace.industry);
  const lockedReason = ctx.mode === "demo" ? t("generator.lockedDemo") : ctx.role === "VIEWER" ? t("generator.lockedViewer") : undefined;

  const repo = await getRepository();
  const [generations, assets, videoRenderer] = await Promise.all([
    repo.listGenerations(workspace.id, { limit: 30 }).then((list) => Promise.all(list.map((g) => failIfStale(g)))),
    repo.listAssets(workspace.id),
    describeVideoRenderer(),
  ]);
  const photos = assets
    .filter((a) => (SCENE_ASSET_TYPES as readonly string[]).includes(a.type) || isSceneClip(a))
    .map((a) => ({ id: a.id, type: a.type, description: a.description, mimeType: a.mimeType, posterPath: a.posterPath, durationSec: a.durationSec }));
  const recentTopics = [...new Set(generations.map((g) => g.input.topic))].slice(0, 2);
  const makeVideo = Boolean(params.contentType && VIDEO_FORMATS.has(params.contentType) && videoRenderer.available);
  const tab = params.contentType && SCRIPT_FORMATS.has(params.contentType) && !makeVideo ? "script" : "post";

  return (
    <Tabs defaultValue={tab} className="gap-0">
      <WorkspaceWelcome workspace={workspace} canEdit={ctx.mode === "authenticated" && ctx.role !== "VIEWER"} />
      <PageHeader
        title={t("generator.title")}
        description={t("generator.description")}
        actions={
          <TabsList>
            <TabsTrigger value="post" className="gap-1.5 px-3">
              <ImageIcon className="size-3.5" /> {t("generator.tabPost")}
            </TabsTrigger>
            <TabsTrigger value="script" className="gap-1.5 px-3">
              <Clapperboard className="size-3.5" /> {t("generator.tabScript")}
            </TabsTrigger>
          </TabsList>
        }
      />
      <TabsContent value="post">
        <PostStudio
          initialGenerations={generations}
          business={{ name: workspace.name, location: workspace.location, logoAssetId: workspace.brand.logoAssetId }}
          photos={photos}
          platforms={workspace.platforms}
          defaultTopic={tab === "post" ? (params.topic ?? "") : ""}
          suggestions={topicSuggestions(workspace.brand, recentTopics)}
          video={{ available: videoRenderer.available, voiceover: describeSpeechConfig().enabled, ...(videoRenderer.available ? {} : { reason: videoRenderer.reason }) }}
          defaultFormat={makeVideo ? "video" : "image_post"}
          postTypes={pack.postTypes.map((p) => ({ id: p.id, label: p.label[locale], starter: p.starter[locale], hint: p.hint[locale] }))}
          seasonal={seasonalTopics(workspace.industry, new Date(), 4).map((s) => s.topic[locale])}
          contentLanguage={contentLanguageOf(workspace.brand.language)}
          regulated={workspace.details.compliance.ruleset !== "none"}
          lockedReason={lockedReason}
        />
      </TabsContent>
      <TabsContent value="script">
        <Suspense fallback={<GeneratorLoading />}>
          <GeneratorWorkbench
            workspace={{
              name: workspace.name,
              industry: workspace.industry,
              location: workspace.location,
              platforms: workspace.platforms,
            }}
          />
        </Suspense>
      </TabsContent>
    </Tabs>
  );
}
