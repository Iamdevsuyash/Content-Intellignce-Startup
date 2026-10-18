/**
 * Live check of every trend source and the full scan → rank → match pipeline (reads .env).
 *
 *   npm run trends:scan -- --industry dermatologist --city "Kolkata, West Bengal" --name "Glow Skin Clinic"
 *   npm run trends:scan -- --sources google-news,calendar   (only some sources)
 * Sources that scrape or need approval are off by default; opt in with TREND_SOURCES_ENABLED=reddit,x
 * In PowerShell quote the separator: npm run trends:scan '--' --industry … (see cli-args.ts).
 * --industry takes an id (healthcare-clinic) or an everyday name (dermatologist, gym, salon, cafe…).
 *
 * Prints per-source health, the top trends and the business matches; writes the full result to
 * .data/trend-scan.json. Exits 1 if fewer than half of the sources returned data.
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { scanTrends } from "../src/lib/trend-intel/service";
import { TREND_SOURCE_IDS, type TrendSourceId } from "../src/lib/trend-intel/types";
import { DEFAULT_BRAND, DEFAULT_DETAILS, type Workspace } from "../src/lib/types";
import { arg, industryArg, listArg, locationArg } from "./cli-args";

async function main() {
  const { industry, services } = industryArg("healthcare-dental");
  const sources = arg("sources")?.split(",").filter((s): s is TrendSourceId => (TREND_SOURCE_IDS as readonly string[]).includes(s));
  const workspace: Workspace = {
    id: "cli",
    name: arg("name", industry === "healthcare-dental" ? "SmileCare Dental Clinic" : "Local Business")!,
    industry,
    location: locationArg("Varanasi, Uttar Pradesh"),
    description: arg("description", "")!,
    handle: "@cli",
    followers: 0,
    platforms: ["instagram"],
    timezone: "Asia/Kolkata",
    plan: "growth",
    brand: { ...DEFAULT_BRAND, services: listArg("services", services), tone: "friendly" },
    details: structuredClone(DEFAULT_DETAILS),
  };

  console.log(`Scanning trends for ${workspace.name} (${industry}) in ${workspace.location}…\n`);
  const result = await scanTrends(workspace, { sources });

  console.log(`Location: ${result.location.city}, ${result.location.region} (${result.location.regionCode ?? "no region code"}), ${result.location.countryName} @ ${result.location.latitude ?? "?"},${result.location.longitude ?? "?"}`);
  console.log("\nSOURCES");
  for (const r of result.reports) {
    console.log(`  ${r.status === "ok" ? "OK   " : r.status === "empty" ? "EMPTY" : r.status === "skipped" ? "OFF  " : "FAIL "} ${r.label.padEnd(24)} ${String(r.count).padStart(3)} signals  ${String(r.latencyMs).padStart(6)} ms  ${r.via ?? ""}${r.cached ? " (cached)" : ""}${r.error ? `  — ${r.error}` : ""}${r.note ? `  — ${r.note}` : ""}`);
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
  // Sources that are off by default (or lack a key) do not count against the run.
  const ran = result.reports.filter((r) => r.status !== "skipped");
  const ok = ran.filter((r) => r.status === "ok").length;
  if (ok < Math.ceil(ran.length / 2)) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
