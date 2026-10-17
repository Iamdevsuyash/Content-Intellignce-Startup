/**
 * Runs the nightly weights job by hand and prints the result.
 *
 *   npm run trends:weights
 *
 * Needs DATABASE_URL for anything to be stored; without it the in-memory data is empty and every
 * weight equals its static prior.
 */
import "dotenv/config";
import { ALL_SOURCE_IDS } from "../src/lib/trend-intel/registry";
import { getLearningStore } from "../src/lib/trend-intel/learning-store";
import { runWeightsJob } from "../src/lib/trend-intel/weights-job";

async function main() {
  const res = await runWeightsJob();
  console.log(`Weights version ${res.version}: ${res.rows} rows across ${res.scopes.length} scope(s), ${res.feedbackEvents} feedback events.\n`);
  const rows = (await (await getLearningStore()).listReliability(res.version)).filter((r) => r.scope === "global");
  console.log("source".padEnd(18), "prior  weight  health  corrob  unique  n");
  for (const id of ALL_SOURCE_IDS) {
    const r = rows.find((x) => x.source === id);
    if (!r) continue;
    const f = (v: number | undefined, d = 2) => (v === undefined ? "  -  " : v.toFixed(d).padStart(5));
    console.log(id.padEnd(18), f(r.priorWeight), f(r.weight, 3), f(r.healthScore), f(r.corroborationRate), f(r.uniqueContribution), String(r.n));
  }
}

main().catch((e) => (console.error(e), process.exit(1)));
