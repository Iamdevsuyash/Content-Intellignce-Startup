/** Trend diagnostics: per-source summary and the trace from a live trend back to its signal. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as debugRoute } from "../src/app/api/cron/trends/debug/route";
import { DEMO_WORKSPACE_ID, getRepository } from "../src/lib/data";
import { runTrendMatch } from "../src/lib/trends/match";
import { trendDiagnostics } from "../src/lib/trends/diagnostics";
import { normaliseKey } from "../src/lib/trends/normalise";
import type { TrendSignalInput } from "../src/lib/types";

process.env.SITARE_FORCE_STATIC = "true";
delete process.env.AI_PROVIDER;
for (const k of ["AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"]) delete process.env[k];

const now = new Date("2026-10-06T12:00:00Z");
const input = (title: string, extra: Partial<TrendSignalInput> = {}): TrendSignalInput => ({
  source: "google_trends", key: normaliseKey(title), title, kind: "topic", region: "IN", language: "en", traffic: 5000, newsItems: [], ...extra,
});

describe("trendDiagnostics", () => {
  it("summarises sources and traces live trends back to their signals", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now });
    const repo = await getRepository();
    const workspace = (await repo.getWorkspace(DEMO_WORKSPACE_ID))!;
    await repo.recordTrendSignals(
      [
        input("World dental health awareness"),
        input("Dental implants cost", { source: "autocomplete", kind: "demand", topic: workspace.industry, traffic: 0 }),
        input("Dentist tips", { source: "google_news", kind: "news", topic: workspace.industry, traffic: 0, newsItems: [{ title: "Dentist tips", url: "https://example.in/a" }] }),
      ],
      now,
    );
    await runTrendMatch({ now, workspaceIds: [DEMO_WORKSPACE_ID] });

    const report = await trendDiagnostics({ now, workspaceId: DEMO_WORKSPACE_ID });
    assert.deepEqual(report.sources.map((s) => s.source), ["autocomplete", "google_news", "google_trends"]);
    assert.deepEqual(report.sources.find((s) => s.source === "autocomplete")?.byKind, { demand: 1 });
    assert.equal(report.sources.find((s) => s.source === "google_news")?.samples[0].headline, "Dentist tips");
    const [ws] = report.workspaces;
    assert.ok(ws.candidates.length >= 1);
    assert.ok(ws.live.length >= 1);
    assert.ok(ws.live.every((l) => l.from), "every live trend traces to a stored signal");
  });

  it("is behind the CRON_SECRET bearer token", async () => {
    process.env.CRON_SECRET = "s3cret";
    assert.equal((await debugRoute(new Request("http://localhost/api/cron/trends/debug"))).status, 401);
    const ok = await debugRoute(new Request("http://localhost/api/cron/trends/debug", { headers: { authorization: "Bearer s3cret" } }));
    assert.equal(ok.status, 200);
    assert.ok((await ok.json()).generatedAt);
  });
});
