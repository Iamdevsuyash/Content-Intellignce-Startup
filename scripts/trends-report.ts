/**
 * Prints the source reliability and consistency report (same data as /admin/trends/sources).
 *
 *   npm run trends:report
 *   npm run trends:report -- --json        (machine-readable)
 */
import "dotenv/config";
import { loadSourceReport } from "../src/lib/trend-intel/report";

const pct = (v: number | undefined) => (v === undefined ? "  - " : `${String(Math.round(v * 100)).padStart(3)}%`);
const num = (v: number | undefined, d = 2) => (v === undefined ? "  -  " : v.toFixed(d).padStart(5));

async function main() {
  const report = await loadSourceReport();
  if (process.argv.includes("--json")) return void console.log(JSON.stringify(report, null, 2));

  console.log(`Trend sources report (${report.generatedAt})\n`);
  console.log("HEALTH BY SOURCE AND AREA (30 days)");
  console.log("source".padEnd(18), "area".padEnd(14), "runs   ok  empty  error  429   p50/p95 ms    items  vs-median  newest-h  consistency");
  for (const r of report.geoRows) {
    console.log(
      r.source.padEnd(18),
      r.geoKey.padEnd(14),
      String(r.attempts).padStart(4),
      pct(r.okRate),
      pct(r.emptyRate),
      pct(r.errorRate),
      pct(r.rate429),
      `${r.p50Ms}/${r.p95Ms}`.padStart(11),
      String(r.itemCount).padStart(8),
      (r.itemCountRatio === undefined ? "-" : `${r.itemCountRatio}x`).padStart(9),
      (r.newestAgeH === undefined ? "-" : r.newestAgeH.toFixed(1)).padStart(9),
      num(r.selfConsistency).padStart(11),
    );
  }

  console.log("\nWEIGHTS, RELIABILITY, FEEDBACK");
  console.log("source".padEnd(18), "health prior weight  corrob  lead-lag(h)  unique  shown acc  gen  pub   psi");
  for (const s of report.sources) {
    console.log(
      s.source.padEnd(18),
      num(s.healthScore).padStart(6),
      num(s.prior).padStart(5),
      num(s.weight, 3).padStart(6),
      pct(s.corroborationRate).padStart(7),
      (s.leadLagHours === undefined ? "-" : `${s.leadLagHours}`).padStart(8),
      pct(s.uniqueContribution).padStart(10),
      String(s.funnel.shown).padStart(6),
      String(s.funnel.accepted).padStart(3),
      String(s.funnel.generated).padStart(4),
      String(s.funnel.published).padStart(4),
      num(s.psi).padStart(6) + (s.drifting ? " DRIFT" : ""),
    );
  }

  console.log("\nALERTS");
  if (!report.alerts.length) console.log("  none");
  for (const a of report.alerts) console.log(`  [${a.kind}] ${a.message}${a.suggestion ? `\n      → ${a.suggestion}` : ""}`);
}

main().catch((e) => (console.error(e), process.exit(1)));
