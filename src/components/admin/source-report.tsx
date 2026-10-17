import { SectionCard } from "@/components/shared/section-card";
import { Badge } from "@/components/ui/badge";
import type { GeoRow, SourceReport, SourceSummary } from "@/lib/trend-intel/report";
import { cn } from "@/lib/utils";

const pct = (v: number | undefined) => (v === undefined ? "–" : `${Math.round(v * 100)}%`);
const num = (v: number | undefined, d = 2) => (v === undefined ? "–" : v.toFixed(d));

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="text-muted-foreground text-xs">–</span>;
  const w = 80;
  const h = 22;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - lo) / span) * (h - 4)}`).join(" ");
  return (
    <svg width={w} height={h} role="img" aria-label={`Weight history: ${values.map((v) => v.toFixed(2)).join(", ")}`}>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-primary" />
    </svg>
  );
}

function HealthCell({ row }: { row: GeoRow }) {
  const bad = row.okRate < 0.5;
  return <span className={cn("tabular", bad && "text-destructive font-medium")}>{pct(row.okRate)}</span>;
}

export function SourceReportView({ report }: { report: SourceReport }) {
  const { alerts, geoRows, sources, agreement } = report;
  return (
    <div className="space-y-6">
      <SectionCard title="Alerts" description="Item counts that dropped by more than half, health under 0.3 for three days, and weekly score drift (PSI above 0.25).">
        {alerts.length === 0 ? (
          <p className="text-muted-foreground text-sm">No alerts.</p>
        ) : (
          <ul className="space-y-2">
            {alerts.map((a, i) => (
              <li key={i} className="rounded-md border p-3 text-sm">
                <div className="flex items-center gap-2">
                  <Badge variant={a.kind === "low-health" ? "destructive" : "outline"}>{a.kind}</Badge>
                  <span>{a.message}</span>
                </div>
                {a.suggestion && <p className="text-muted-foreground mt-1 text-xs">{a.suggestion}</p>}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Health by source and area" description="Last 30 days. Latency is p50 / p95 in milliseconds. Items compares today with the 7-day median.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-muted-foreground border-b">
              <tr>
                {["Source", "Area", "Runs", "OK", "Empty", "Error", "429", "p50 / p95", "Items", "vs median", "Newest (h)", "Self-consistency"].map((h) => (
                  <th key={h} className="px-2 py-2 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {geoRows.length === 0 && (
                <tr>
                  <td colSpan={12} className="text-muted-foreground px-2 py-4">
                    No runs recorded yet. Run a scan first.
                  </td>
                </tr>
              )}
              {geoRows.map((r) => (
                <tr key={`${r.source}|${r.geoKey}`} className="border-b last:border-0">
                  <td className="px-2 py-1.5 font-medium">{r.source}</td>
                  <td className="px-2 py-1.5">{r.geoKey}</td>
                  <td className="tabular px-2 py-1.5">{r.attempts}</td>
                  <td className="px-2 py-1.5">
                    <HealthCell row={r} />
                  </td>
                  <td className="tabular px-2 py-1.5">{pct(r.emptyRate)}</td>
                  <td className="tabular px-2 py-1.5">{pct(r.errorRate)}</td>
                  <td className="tabular px-2 py-1.5">{pct(r.rate429)}</td>
                  <td className="tabular px-2 py-1.5 whitespace-nowrap">
                    {r.p50Ms} / {r.p95Ms}
                  </td>
                  <td className="tabular px-2 py-1.5">{r.itemCount}</td>
                  <td className={cn("tabular px-2 py-1.5", r.itemCountRatio !== undefined && r.itemCountRatio < 0.5 && "text-destructive font-medium")}>{r.itemCountRatio === undefined ? "–" : `${r.itemCountRatio}x`}</td>
                  <td className="tabular px-2 py-1.5">{r.newestAgeH === undefined ? "–" : r.newestAgeH.toFixed(1)}</td>
                  <td className="tabular px-2 py-1.5">{num(r.selfConsistency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="Weights, reliability and feedback" description="Weight against its prior, with its history. Lead-lag is hours the source sees a trend before Google Trends (negative: after). Funnel counts are shares of trends the source contributed to.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-muted-foreground border-b">
              <tr>
                {["Source", "Health", "Prior", "Weight", "History", "Corroboration", "Lead-lag (h)", "Unique", "Shown", "Accepted", "Generated", "Published", "Drift (PSI)"].map((h) => (
                  <th key={h} className="px-2 py-2 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sources.map((s: SourceSummary) => (
                <tr key={s.source} className="border-b last:border-0">
                  <td className="px-2 py-1.5 font-medium">{s.source}</td>
                  <td className="tabular px-2 py-1.5">{num(s.healthScore)}</td>
                  <td className="tabular px-2 py-1.5">{num(s.prior)}</td>
                  <td className={cn("tabular px-2 py-1.5", s.weight !== undefined && Math.abs(s.weight - s.prior) > 0.05 && "font-medium")}>{num(s.weight, 3)}</td>
                  <td className="px-2 py-1.5">
                    <Sparkline values={s.weightHistory.map((h) => h.weight)} />
                  </td>
                  <td className="tabular px-2 py-1.5">{pct(s.corroborationRate)}</td>
                  <td className="tabular px-2 py-1.5">{s.leadLagHours === undefined ? "–" : `${s.leadLagHours} (n=${s.leadLagN})`}</td>
                  <td className="tabular px-2 py-1.5">{pct(s.uniqueContribution)}</td>
                  <td className="tabular px-2 py-1.5">{s.funnel.shown}</td>
                  <td className="tabular px-2 py-1.5">{s.funnel.accepted}</td>
                  <td className="tabular px-2 py-1.5">{s.funnel.generated}</td>
                  <td className="tabular px-2 py-1.5">{s.funnel.published}</td>
                  <td className={cn("tabular px-2 py-1.5", s.drifting && "text-destructive font-medium")}>{num(s.psi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="Cross-source agreement" description="Share of trends two sources both saw this week (Jaccard). Darker is more agreement.">
        <div className="overflow-x-auto">
          <table className="text-xs" aria-label="Cross-source agreement heatmap">
            <thead>
              <tr>
                <th />
                {agreement.sources.map((s) => (
                  <th key={s} className="text-muted-foreground px-1 pb-1 font-normal [writing-mode:vertical-rl]">
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {agreement.sources.map((a, i) => (
                <tr key={a}>
                  <th className="text-muted-foreground pr-2 text-right font-normal whitespace-nowrap">{a}</th>
                  {agreement.matrix[i].map((v, j) => (
                    <td key={j} title={`${a} / ${agreement.sources[j]}: ${v}`} className="size-7 text-center tabular" style={{ backgroundColor: `color-mix(in oklab, var(--primary) ${Math.round(v * 100)}%, transparent)` }}>
                      {v > 0 ? v.toFixed(2).replace(/^0/, "") : ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
