/**
 * Which businesses see their trend ideas in Hinglish: those whose customers speak Hindi (from the
 * service area, else onboarding plus the location's defaults). The trend text itself stays English;
 * the Hinglish is a copy next to it. Offline (mock) model.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getDemoDataset } from "../src/lib/demo/seed";
import { accountSignals } from "../src/lib/analytics/aggregate";
import type { WorkspaceContext } from "../src/lib/ai/context";
import { matchTrends, type TrendCandidate } from "../src/lib/ai/services/match-trends";
import { showsTrendsInHinglish } from "../src/lib/trends/regions";
import type { Workspace, WorkspaceLocation } from "../src/lib/types";
import { customerLanguagesFor, wantsHinglish } from "../src/lib/workspace/language";

process.env.SITARE_FORCE_STATIC = "true";
for (const k of ["AI_PROVIDER", "AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"]) delete process.env[k];

const ds = getDemoDataset();
const base: WorkspaceContext = { ...ds, signals: accountSignals(ds.posts) };

const business = (language: string, customerLanguages: ("en" | "hi")[], location: string): Workspace => ({
  ...base.workspace,
  location,
  brand: { ...base.workspace.brand, language },
  details: { ...base.workspace.details, customerLanguages },
});
const area = (stateCode: string, customerLanguages: string[]) => ({ stateCode, cityCanonical: "x", customerLanguages }) as unknown as WorkspaceLocation;

const candidate: TrendCandidate = { id: "c1", title: "World dental health awareness", kind: "topic", detail: "5000+ searches", headlines: [] };

describe("wantsHinglish", () => {
  it("is true for Hinglish, or English or Hindi posts with Hindi-speaking customers", () => {
    assert.equal(wantsHinglish("Hinglish"), true);
    assert.equal(wantsHinglish(" hinglish "), true);
    assert.equal(wantsHinglish("English", ["hi"]), true);
    assert.equal(wantsHinglish("English", ["en", "hi"]), true);
    assert.equal(wantsHinglish("Hindi", ["hi"]), true);
  });

  it("is false when customers do not speak Hindi", () => {
    assert.equal(wantsHinglish("English"), false);
    assert.equal(wantsHinglish("English", ["en"]), false);
    assert.equal(wantsHinglish("English", ["ta", "en"]), false);
    assert.equal(wantsHinglish("Tamil", ["hi"]), false);
  });
});

describe("customerLanguagesFor", () => {
  const ws = { details: { customerLanguages: ["en"] } };
  it("uses the service area's list when one is saved, even without Hindi", () => {
    assert.deepEqual(customerLanguagesFor(ws, { customerLanguages: ["ta", "en"] }, ["hi"]), ["ta", "en"]);
  });
  it("otherwise joins onboarding's languages and the location's defaults", () => {
    assert.deepEqual(customerLanguagesFor(ws, null, ["hi", "en"]), ["en", "hi"]);
  });
});

describe("showsTrendsInHinglish", () => {
  it("an English-posting business in a Hindi-speaking city gets Hinglish by default", () => {
    assert.equal(showsTrendsInHinglish(business("English", ["en"], "Lucknow, Uttar Pradesh")), true);
  });
  it("a Tamil Nadu business does not", () => {
    assert.equal(showsTrendsInHinglish(business("English", ["en"], "Chennai, Tamil Nadu")), false);
  });
  it("the owner's service-area languages decide, both ways", () => {
    assert.equal(showsTrendsInHinglish(business("English", ["en"], "Lucknow, Uttar Pradesh"), area("IN-UP", ["en"])), false);
    assert.equal(showsTrendsInHinglish(business("English", ["en"], "Chennai, Tamil Nadu"), area("IN-TN", ["ta", "hi"])), true);
  });
  it("Hindi-posting businesses get Hinglish ideas", () => {
    assert.equal(showsTrendsInHinglish(business("Hindi", ["hi"], "Chennai, Tamil Nadu")), true);
  });
});

describe("matchTrends text language", () => {
  const run = async (hinglish: boolean) => (await matchTrends(base, [candidate], undefined, { hinglish })).data.matches[0];

  it("keeps the main text in English and adds a Roman-script Hinglish copy when asked", async () => {
    const m = await run(true);
    assert.match(m.contentIdeas[0], /wants you to know/);
    assert.ok(m.hinglish, "Hinglish copy present");
    assert.equal(m.hinglish.contentIdeas.length, m.contentIdeas.length);
    assert.ok(m.hinglish.contentIdeas.some((i) => /aapko|aasan|taiyari/.test(i)), "ideas are Hinglish");
    for (const text of [m.hinglish.name, m.hinglish.angle, ...m.hinglish.contentIdeas]) assert.ok(!/[ऀ-ॿ]/.test(text), "Roman script only");
  });

  it("adds no copy when not asked", async () => {
    const m = await run(false);
    assert.equal(m.hinglish, undefined);
    assert.match(m.contentIdeas[0], /wants you to know/);
  });
});
