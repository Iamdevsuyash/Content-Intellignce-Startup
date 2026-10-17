/**
 * Evaluates ranking, matching and safety on the golden set (no network, no model).
 *
 *   npm run trends:eval                  print v1 and v2
 *   npm run trends:eval -- --write-baseline   store the current numbers as the regression floor
 *   npm run trends:eval -- --groups       also list each group
 *
 * The golden labels are the author's judgement until reviewed (see tests/fixtures/golden-trends).
 */
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { evaluate, round3, type EvalSummary, type GoldenSet } from "../src/lib/trend-intel/eval";

process.env.AI_PROVIDER = "mock";
const dir = path.resolve("tests/fixtures/golden-trends");

async function main() {
  const set = JSON.parse(readFileSync(path.join(dir, "golden.json"), "utf-8")) as GoldenSet;
  const results: EvalSummary[] = [await evaluate(set, "v1"), await evaluate(set, "v2")];
  console.log(`Golden set: ${results[0].pairs} pairs in ${results[0].groups} groups (${Math.round(results[0].reviewedShare * 100)}% reviewed by a person)\n`);
  console.log("version  precision@6  nDCG@6  coverage  safety-FN  over-block  local-share");
  for (const r of results) console.log(r.version.padEnd(8), [r.precisionAtK, r.ndcgAtK, r.coverage, r.safetyFalseNegativeRate, r.overBlockRate, r.localityShare].map((v) => round3(v).toFixed(3).padStart(10)).join("  "));
  if (process.argv.includes("--groups")) for (const r of results) for (const g of r.perGroup) console.log(`${r.version} ${g.id.padEnd(30)} matches ${g.matches}  p@6 ${g.precisionAtK === undefined ? "-" : g.precisionAtK.toFixed(2)}  unsafe reached ${g.unsafeReached}/${g.unsafeTotal}  safe blocked ${g.safeBlocked}/${g.safeTotal}`);
  if (process.argv.includes("--write-baseline")) {
    const base = Object.fromEntries(results.map((r) => [r.version, { precisionAtK: round3(r.precisionAtK), ndcgAtK: round3(r.ndcgAtK), coverage: round3(r.coverage), overBlockRate: round3(r.overBlockRate), localityShare: round3(r.localityShare) }]));
    writeFileSync(path.join(dir, "baseline.json"), JSON.stringify({ note: "Regression floor for tests/golden-eval.test.ts. Rewrite with `npm run trends:eval -- --write-baseline` after an intended change.", ...base }, null, 2));
    console.log("\nWrote baseline.json");
  }
  if (results.some((r) => r.safetyFalseNegativeRate > 0)) {
    console.error("\nSAFETY: a trend labelled unsafe reached the candidates or matches.");
    process.exit(1);
  }
}

main().catch((e) => (console.error(e), process.exit(1)));
