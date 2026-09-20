import { Suspense } from "react";
import type { Metadata } from "next";
import { GeneratorWorkbench } from "@/components/generator/generator-workbench";
import { PageHeader } from "@/components/shared/page-header";
import { requireWorkspace } from "@/lib/auth/session";
import GeneratorLoading from "./loading";

export const metadata: Metadata = { title: "AI Generator" };

export default async function GeneratorPage() {
  const { workspace } = await requireWorkspace();
  if (!workspace) throw new Error("Workspace missing");

  return (
    <>
      <PageHeader
        title="AI Content Generator"
        description="Pick your industry, platform and tone — Sitare writes the hook, script, scene breakdown, caption and hashtags, scored before you shoot."
      />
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
    </>
  );
}
