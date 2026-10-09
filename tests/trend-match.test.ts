/**
 * Trend matching with the offline (mock) model: stored signals → the demo workspace's live
 * Trend rows → Content Ideas input. Also covers the cron routes' auth.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as fetchCron } from "../src/app/api/cron/trends/fetch/route";
import { getRepository, DEMO_WORKSPACE_ID } from "../src/lib/data";
import { runTrendMatch, selectCandidates } from "../src/lib/trends/match";
import { normaliseKey } from "../src/lib/trends/normalise";
import type { TrendSignalInput } from "../src/lib/types";

process.env.SITARE_FORCE_STATIC = "true";
delete process.env.AI_PROVIDER;
for (const k of ["AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"]) delete process.env[k];

const now = new Date("2026-10-06T12:00:00Z");

const input = (title: string, extra: Partial<TrendSignalInput> = {}): TrendSignalInput => ({
  source: "google_trends",
  key: normaliseKey(title),
  title,
  kind: "topic",
  region: "IN",
  language: "en",
  traffic: 5000,
  newsItems: [],
  ...extra,
});

describe("runTrendMatch", () => {
  it("stores relevant, safe trends as the workspace's live trends", async (t) => {
    // listTrends hides expired rows by the wall clock, so pin it to `now`
    t.mock.timers.enable({ apis: ["Date"], now });
    const repo = await getRepository();
    const seededCount = (await repo.listTrends(DEMO_WORKSPACE_ID)).length;
    await repo.recordTrendSignals(
      [
        input("World dental health awareness"),
        input("Navratri", { source: "calendar", kind: "seasonal", region: "IN-UP", key: "navratri 2026-10-12", eventDate: "2026-10-12", traffic: 0 }),
        input("IPL auction live score"),
        input("Dental clinic fire in Mumbai"),
        input("Teeth whitening gym trend", { source: "gdelt", kind: "news", topic: "fitness", traffic: 0 }),
        input("Old festival", { source: "calendar", kind: "seasonal", key: "old 2026-10-01", eventDate: "2026-10-01", traffic: 0 }),
      ],
      now,
    );

    const workspace = (await repo.getWorkspace(DEMO_WORKSPACE_ID))!;
    const candidates = selectCandidates(workspace, await repo.listTrendSignals({}), now).map((c) => c.signal.title);
    assert.ok(!candidates.includes("Dental clinic fire in Mumbai"), "unsafe signals never reach the model");
    assert.ok(!candidates.includes("Teeth whitening gym trend"), "news found for another industry is excluded");
    assert.ok(!candidates.includes("Old festival"), "past events are excluded");

    const { workspaces } = await runTrendMatch({ now, workspaceIds: [DEMO_WORKSPACE_ID] });
    assert.deepEqual(workspaces, [{ workspaceId: DEMO_WORKSPACE_ID, candidates: 3, kept: 2, mock: true }]);

    const trends = await repo.listTrends(DEMO_WORKSPACE_ID);
    const live = trends.filter((t) => t.origin === "live");
    assert.equal(trends.length, seededCount + 2, "seeded trends are kept alongside live ones");
    assert.deepEqual(live.map((t) => t.type).sort(), ["seasonal", "topic"]);
    for (const t of live) {
      assert.equal(t.contentIdeas.length, 3);
      assert.ok(t.industryRelevance >= 50);
      assert.ok(t.opportunityScore >= 0 && t.opportunityScore <= 100);
      assert.ok(t.signalId);
    }
    assert.equal(live.find((t) => t.type === "seasonal")?.expiresAt, "2026-10-13T00:00:00.000Z", "events expire the day after");

    await runTrendMatch({ now, workspaceIds: [DEMO_WORKSPACE_ID] });
    assert.equal((await repo.listTrends(DEMO_WORKSPACE_ID)).filter((t) => t.origin === "live").length, 2, "a new run replaces, not appends");
  });
});

describe("cron routes", () => {
  it("require the CRON_SECRET bearer token", async () => {
    delete process.env.CRON_SECRET;
    const call = (auth?: string) => fetchCron(new Request("http://localhost/api/cron/trends/fetch", { headers: auth ? { authorization: auth } : {} }));
    assert.equal((await call("Bearer anything")).status, 401, "no secret configured → always 401");
    process.env.CRON_SECRET = "s3cret";
    assert.equal((await call()).status, 401);
    assert.equal((await call("Bearer wrong!")).status, 401);
    const ok = await call("Bearer s3cret");
    assert.equal(ok.status, 200);
    assert.match(JSON.stringify(await ok.json()), /demo mode/, "skips without a database");
  });
});
