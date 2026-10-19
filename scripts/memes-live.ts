/**
 * Live check of the editor's meme signal: reads the real Indian meme communities once and prints what
 * the editor would suggest for a few kinds of business. Run: npx tsx scripts/memes-live.ts
 */
import { recommendMemes, topSightings } from "../src/lib/editor/memes/recommend";
import { fetchMemeTrending } from "../src/lib/editor/memes/trending";

async function main() {
  const started = Date.now();
  const signal = await fetchMemeTrending();
  console.log(`Read ${signal.sightings.length} posts in ${((Date.now() - started) / 1000).toFixed(1)} s from`, [...new Set(signal.sightings.map((s) => s.source))].join(", "));
  console.log("\nTop of the week:");
  for (const s of topSightings(signal.sightings, 6)) console.log(`  #${s.rank} ${s.source}: ${s.title}`);

  for (const industry of ["restaurant", "healthcare-dental", "fitness", "ecommerce"] as const) {
    console.log(`\n== ${industry}`);
    for (const r of recommendMemes({ industry, name: "Demo Business", language: "en" }, { description: "", tags: [], item: "" }, signal.sightings).slice(0, 4)) {
      const hot = r.sightings.map((s) => `${s.source} "${s.title.slice(0, 50)}"`).join("; ");
      console.log(`  ${r.score.toFixed(2)}  ${r.name} (${r.origin})${hot ? `  HOT: ${hot}` : ""}\n        -> ${r.captions[0]}`);
    }
  }
}
main().catch((err) => {
  console.error("Live read failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
