/**
 * Live check of every trend source and the full scan → rank → match pipeline (reads .env).
 *
 *   npm run trends:scan -- --industry healthcare-dental --location "Varanasi, Uttar Pradesh" --name "SmileCare Dental"
 *   npm run trends:scan -- --sources reddit,x          (only some sources, no LLM call skipped)
 *
 * Prints per-source health, the top trends and the business matches; writes the full result to
 * .data/trend-scan.json. Exits 1 if fewer than half of the sources returned data.
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { scanTrends } from "../src/lib/trend-intel/service";
import { TREND_SOURCE_IDS, type TrendSourceId } from "../src/lib/trend-intel/types";
import { DEFAULT_BRAND, INDUSTRIES, type Industry, type Workspace } from "../src/lib/types";

function arg(name: string, fallback?: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

async function main() {
  const industry = (arg("industry", "healthcare-dental") as Industry) ?? "healthcare-dental";
  if (!INDUSTRIES.some((i) => i.value === industry)) throw new Error(`Unknown industry ${industry}`);
  const sources = arg("sources")?.split(",").filter((s): s is TrendSourceId => (TREND_SOURCE_IDS as readonly string[]).includes(s));
  const workspace: Workspace = {
    id: "cli",
    name: arg("name", "SmileCare Dental Clinic")!,
    industry,
    location: arg("location", "Varanasi, Uttar Pradesh")!,
    description: arg("description", "Family dental clinic")!,
    handle: "@cli",
    followers: 0,
    platforms: ["instagram"],
    timezone: "Asia/Kolkata",
    plan: "growth",
    brand: { ...DEFAULT_BRAND, services: (arg("services", "") ?? "").split(",").filter(Boolean), tone: "friendly" },
  };

  console.log(`Scanning trends for ${workspace.name} (${industry}) in ${workspace.location}…\n`);
  const result = await scanTrends(workspace, { sources });

  console.log(`Location: ${result.location.city}, ${result.location.region} (${result.location.regionCode ?? "no region code"}), ${result.location.countryName} @ ${result.location.latitude ?? "?"},${result.location.longitude ?? "?"}`);
  console.log("\nSOURCES");
  for (const r of result.reports) {
    console.log(`  ${r.status === "ok" ? "OK   " : r.status === "empty" ? "EMPTY" : "FAIL "} ${r.label.padEnd(24)} ${String(r.count).padStart(3)} signals  ${String(r.latencyMs).padStart(6)} ms  ${r.via ?? ""}${r.error ? `  — ${r.error}` : ""}`);
  }

  console.log(`\nTOP TRENDS (${result.totalSignals} signals → ${result.trends.length} clusters)`);
  for (const t of result.trends.slice(0, 25)) {
    console.log(
      `  ${String(t.score).padStart(3)}  rel ${String(t.relevance).padStart(3)}  ${t.safety.safe ? "     " : "UNSAFE"} ${t.locality.level.padEnd(7)} ${t.kind.padEnd(9)} ${t.sources.join("+").padEnd(22)} ${t.title.slice(0, 70)}${t.safety.reason ? `  (${t.safety.reason})` : ""}`,
    );
  }

  console.log(`\nMATCHES for ${workspace.name} (${result.provider}${result.mock ? ", deterministic" : ""}): ${result.summary}`);
  for (const m of result.matches) {
    console.log(`  [${m.fitScore}] ${m.format.toUpperCase()} — "${m.title}"\n        angle: ${m.angle}\n        hook:  ${m.hook}\n        local: ${m.localConnection}\n        tags:  #${m.hashtags.join(" #")}`);
  }

  mkdirSync(".data", { recursive: true });
  writeFileSync(".data/trend-scan.json", JSON.stringify(result, null, 2));
  console.log(`\nDone in ${result.durationMs} ms. Full result: .data/trend-scan.json`);
  const ok = result.reports.filter((r) => r.status === "ok").length;
  if (ok < Math.ceil(result.reports.length / 2)) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
