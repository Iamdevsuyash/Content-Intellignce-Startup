/**
 * The editor's meme suggestions for one workspace: its industry, name and language from the Business
 * Profile, the owner's typed context, and the week's hot posts. Server-only (it reads the network cache).
 */
import "server-only";
import type { Workspace } from "@/lib/types";
import { contentLanguageOf } from "@/lib/workspace/language";
import { recommendMemes, topSightings, type MemeContext, type MemeRecommendation } from "./recommend";
import { getMemeTrending, type MemeSighting } from "./trending";

export interface MemeSuggestions {
  recommendations: MemeRecommendation[];
  /** The week's top posts on Indian meme pages, for reference with a link; empty when the signal is unavailable. */
  trending: MemeSighting[];
  /** False when the live signal could not be read; the list is then ranked by business fit alone. */
  live: boolean;
  fetchedAt: string | null;
}

export async function suggestMemes(workspace: Pick<Workspace, "name" | "industry" | "brand" | "description">, context: MemeContext): Promise<MemeSuggestions> {
  const signal = await getMemeTrending();
  const language = contentLanguageOf(workspace.brand.language) === "hi" ? "hi" : "en";
  return {
    recommendations: recommendMemes({ industry: workspace.industry, name: workspace.name, language }, { ...context, description: `${workspace.description} ${context.description}`.trim() }, signal.sightings),
    trending: topSightings(signal.sightings),
    live: signal.live,
    fetchedAt: signal.live ? signal.fetchedAt : null,
  };
}
