/**
 * End-to-end trend → post pipeline without the web server (reads .env):
 *
 *   register a local business → scan live trends → match to the business → generate the post
 *   (script → storyboard → asset selection → image generation → composition → quality check)
 *
 *   npm run trends:pipeline -- --name "Kashi Smile Dental Studio" --industry healthcare-dental \
 *       --location "Varanasi, Uttar Pradesh" --services "teeth whitening,braces,root canal" [--pick 2]
 *
 * Writes the final post to .data/trend-post-<n>.png and the full record to .data/trend-post-<n>.json.
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { getRepository } from "../src/lib/data";
import { runGeneration } from "../src/lib/pipeline/orchestrator";
import { describeImageConfig } from "../src/lib/ai/image/config";
import { describeConfig } from "../src/lib/ai/config";
import { getStorage } from "../src/lib/storage";
import type { QualityReport } from "../src/lib/pipeline/schemas";
import { matchToGenerationInput, scanTrends } from "../src/lib/trend-intel/service";
import { arg, industryArg, listArg, locationArg } from "./cli-args";

async function main() {
  const { industry, services: aliasServices } = industryArg("healthcare-dental");
  const dental = industry === "healthcare-dental";
  const location = locationArg("Varanasi, Uttar Pradesh");
  const city = location.split(",")[0].replace(/[^\p{L}\s]/gu, "").trim();
  const name = arg("name", dental ? "Kashi Smile Dental Studio" : `${city} Local Business`)!;
  const repo = await getRepository();
  console.log(`LLM: ${JSON.stringify(describeConfig())}\nImages: ${JSON.stringify(describeImageConfig())}\n`);

  // 1. A local business signs up.
  const user = await repo.upsertUser({ id: `cli-${Date.now()}`, email: "owner@example.com", fullName: "Business Owner" });
  const workspace = await repo.createWorkspace(user.id, {
    name,
    industry,
    location,
    description: arg("description", dental ? "Family dental studio near Lanka, Varanasi: check-ups, whitening, braces and painless root canals." : `${name} in ${city}.`)!,
    handle: arg("handle", `@${name.toLowerCase().replace(/[^a-z0-9]/g, "")}`)!,
    followers: 0,
    platforms: ["instagram"],
    timezone: "Asia/Kolkata",
    plan: "growth",
    brand: {
      services: listArg("services", dental ? ["teeth whitening", "braces", "root canal", "kids dentistry"] : aliasServices),
      targetAudience: arg("audience", `Families and young professionals in ${city}`)!,
      usp: arg("usp", dental ? "Painless treatment with transparent pricing" : "")!,
      goals: ["More appointment bookings"],
      tone: "friendly",
      colors: listArg("colors", ["#0E7490", "#F59E0B", "#F8FAFC"]),
    },
  });
  console.log(`1. Registered ${workspace.name} (${workspace.industry}) in ${workspace.location} → ${workspace.id}`);

  // 2–3. Live trends, matched to this business.
  const scan = await scanTrends(workspace);
  const ok = scan.reports.filter((r) => r.status === "ok").length;
  console.log(`2. Scanned ${scan.totalSignals} signals from ${ok}/${scan.reports.length} sources in ${scan.durationMs} ms (${scan.trends.length} trends, ${scan.trends.filter((t) => !t.safety.safe).length} unsafe filtered)`);
  for (const r of scan.reports) console.log(`     ${r.status.padEnd(5)} ${r.label.padEnd(24)} ${String(r.count).padStart(3)}  ${r.via ?? r.error ?? ""}`);
  console.log(`3. ${scan.summary}`);
  scan.matches.forEach((m, i) => console.log(`     ${i + 1}. [${m.fitScore}] ${m.format.padEnd(8)} ${m.hook}   ← "${m.title.slice(0, 60)}" (${m.sources.join("+")})`));
  if (!scan.matches.length) throw new Error("No trend matched the business");

  // 4. Generate the post for the chosen match.
  const pick = Math.max(1, Math.min(scan.matches.length, Number(arg("pick", "1"))));
  const match = scan.matches[pick - 1];
  const input = matchToGenerationInput(match);
  console.log(`4. Generating post for match ${pick}: "${match.hook}"`);
  const job = await repo.createGeneration(workspace.id, { format: "image_post", input, createdById: user.id });
  const done = await runGeneration(workspace.id, job.id);
  if (!done) throw new Error("The generation disappeared while running");

  for (const [stage, rec] of Object.entries(done.stages)) {
    console.log(`     ${stage.padEnd(16)} ${String(rec?.status).padEnd(9)} ${rec?.provider ?? ""}${rec?.model ? `/${rec.model}` : ""} ${rec?.latencyMs ?? 0} ms${rec?.attempts && rec.attempts > 1 ? ` (${rec.attempts} attempts)` : ""}${rec?.error ? ` — ${rec.error}` : ""}`);
  }
  if (done.status !== "completed" || !done.outputAssetId) throw new Error(`Generation ${done.status}: ${done.error}`);

  const asset = await repo.getAsset(workspace.id, done.outputAssetId);
  const bytes = await (await getStorage()).get(asset!.storagePath);
  if (!bytes) throw new Error("Final post file is missing from storage");
  mkdirSync(".data", { recursive: true });
  const file = `.data/trend-post-${pick}.png`;
  writeFileSync(file, bytes);
  const script = done.stages.script?.output as { headline: string; supportingLine: string; cta: string; caption: string; hashtags: string[] };
  const qc = done.stages.quality_check?.output as QualityReport | undefined;
  const open = qc?.checks.filter((c) => c.status !== "pass") ?? [];
  writeFileSync(`.data/trend-post-${pick}.json`, JSON.stringify({ workspace, match, input, generation: done }, null, 2));

  console.log(`\n5. POST READY → ${file} (${asset!.width}×${asset!.height})`);
  console.log(`   Headline:   ${script.headline}\n   Supporting: ${script.supportingLine}\n   CTA:        ${script.cta}`);
  console.log(`   Caption:\n${script.caption.replace(/^/gm, "     ")}`);
  console.log(`   Hashtags:   #${script.hashtags.join(" #")}`);
  console.log(`   Quality:    ${qc ? `${qc.passed ? "passed" : "open issues"}${open.length ? ` — ${open.map((c) => `${c.status}: ${c.label}: ${c.detail}`).join("; ")}` : ""}` : "n/a"}`);
  console.log(`   Cost:       $${done.costUsd.toFixed(4)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
