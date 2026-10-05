"use client";

import { useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ImageIcon, Sparkles, Wand2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { callAI, type AIMeta } from "@/lib/ai/browser";
import type { GenerateInput, GeneratedContent } from "@/lib/ai/schemas";
import { CONTENT_FORMATS, type ContentFormat, type Industry, type Platform } from "@/lib/types";
import { GeneratorForm, type GeneratorFormValues } from "./generator-form";
import { GeneratorResult } from "./generator-result";
import { OptimizePanel } from "./optimize-panel";
import { PostStudio } from "./post-studio";

export interface GeneratorWorkspace {
  name: string;
  industry: Industry;
  location: string;
  platforms: Platform[];
}

export interface Generation {
  id: string;
  createdAt: number;
  input: GeneratorFormValues;
  result: GeneratedContent;
  meta: AIMeta;
}

export function GeneratorWorkbench({ workspace }: { workspace: GeneratorWorkspace }) {
  const params = useSearchParams();
  const topicParam = params.get("topic") ?? "";
  const contentTypeParam = params.get("contentType");

  const [values, setValues] = useState<GeneratorFormValues>({
    industry: workspace.industry,
    platform: workspace.platforms[0] ?? "instagram",
    contentType: (CONTENT_FORMATS as string[]).includes(contentTypeParam ?? "") ? (contentTypeParam as ContentFormat) : "reel",
    audience: `Families and young professionals in ${workspace.location.split(",")[0]}`,
    tone: "educational",
    topic: topicParam,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Generation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const active = history.find((g) => g.id === activeId) ?? null;

  const generate = useCallback(
    async (input: GeneratorFormValues) => {
      setLoading(true);
      setError(null);
      try {
        const body: GenerateInput = {
          industry: input.industry,
          platform: input.platform,
          contentType: input.contentType,
          audience: input.audience,
          tone: input.tone,
          topic: input.topic || undefined,
          brandName: workspace.name,
          location: workspace.location,
        };
        const res = await callAI<GeneratedContent, GenerateInput>("/api/ai/generate", body);
        const gen: Generation = { id: `gen_${Date.now()}`, createdAt: Date.now(), input, result: res.data, meta: res.meta };
        setHistory((h) => [gen, ...h].slice(0, 8));
        setActiveId(gen.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Generation failed");
      } finally {
        setLoading(false);
      }
    },
    [workspace.location, workspace.name],
  );

  const swapHook = (hook: string) => {
    if (!active) return;
    const alts = [active.result.hook, ...active.result.alternativeHooks].filter((h) => h !== hook);
    const updated: Generation = { ...active, result: { ...active.result, hook, alternativeHooks: alts.slice(0, 3) } };
    setHistory((h) => h.map((g) => (g.id === active.id ? updated : g)));
  };

  return (
    <Tabs defaultValue={params.get("tab") === "post" ? "post" : "generate"} className="gap-6">
      <TabsList>
        <TabsTrigger value="post" className="gap-1.5">
          <ImageIcon className="size-3.5" /> Branded post
        </TabsTrigger>
        <TabsTrigger value="generate" className="gap-1.5">
          <Sparkles className="size-3.5" /> Generate
        </TabsTrigger>
        <TabsTrigger value="optimize" className="gap-1.5">
          <Wand2 className="size-3.5" /> Optimize existing content
        </TabsTrigger>
      </TabsList>

      <TabsContent value="generate">
        <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
          <GeneratorForm
            values={values}
            onChange={setValues}
            onSubmit={() => generate(values)}
            loading={loading}
            history={history}
            activeId={activeId}
            onSelectHistory={(id) => {
              const g = history.find((x) => x.id === id);
              if (g) {
                setActiveId(id);
                setValues(g.input);
              }
            }}
          />
          <GeneratorResult generation={active} loading={loading} error={error} onRegenerate={() => generate(values)} onSwapHook={swapHook} />
        </div>
      </TabsContent>

      <TabsContent value="post">
        <PostStudio defaultPlatform={values.platform} initialTopic={topicParam} />
      </TabsContent>

      <TabsContent value="optimize">
        <OptimizePanel defaultPlatform={values.platform} />
      </TabsContent>
    </Tabs>
  );
}
