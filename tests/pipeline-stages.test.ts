/**
 * Script and storyboard stages: schemas, deterministic mocks, brand injection and the
 * draft → storyboard rules. LLM calls are stubbed at `fetch`; no network.
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { getDemoDataset } from "../src/lib/demo/seed";
import { accountSignals } from "../src/lib/analytics/aggregate";
import type { WorkspaceContext } from "../src/lib/ai/context";
import { runScriptStage } from "../src/lib/pipeline/stages/script";
import { buildBackgroundPrompt, buildStoryboard, runStoryboardStage } from "../src/lib/pipeline/stages/storyboard";
import { postScriptSchema, storyboardSchema, type PostScript, type StoryboardDraft } from "../src/lib/pipeline/schemas";
import type { Asset, GenerationInput, Workspace } from "../src/lib/types";

const ds = getDemoDataset();
const ctx: WorkspaceContext = { ...ds, signals: accountSignals(ds.posts) };
const MOCK = { provider: "mock" as const };
const OPENAI = { provider: "openai", apiKey: "test-key", baseUrl: "https://llm.test/v1" };
const input: GenerationInput = { topic: "why gums bleed while brushing", platform: "instagram" };

const realFetch = globalThis.fetch;
const realWarn = console.warn;
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
});

/** Stub the OpenAI-compatible endpoint; returns the captured request bodies. */
function stubLLM(content: unknown) {
  const bodies: { messages: { role: string; content: string }[] }[] = [];
  globalThis.fetch = (async (_url: string | URL, init: RequestInit = {}) => {
    bodies.push(JSON.parse(String(init.body)));
    return Response.json({ choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }] });
  }) as typeof fetch;
  return bodies;
}

function asset(over: Partial<Asset>): Asset {
  return {
    id: "a1",
    workspaceId: ctx.workspace.id,
    type: "photo",
    source: "upload",
    storagePath: "x",
    mimeType: "image/jpeg",
    width: 1080,
    height: 1350,
    bytes: 1,
    durationSec: null,
    posterPath: null,
    description: "Dr. Mehta greeting a patient at reception",
    tags: ["reception", "team"],
    attribution: null,
    usageCount: 0,
    lastUsedAt: null,
    createdAt: "2026-10-01T00:00:00.000Z",
    ...over,
  };
}

const script: PostScript = {
  headline: "Bleeding gums aren't normal",
  supportingLine: "Two-minute habits that fix most cases within a week.",
  cta: "Book your visit",
  caption: "Bleeding gums while brushing is an early warning sign. Here is what to do about it.",
  hashtags: ["oralhealth", "varanasi", "dentist"],
  altText: "Branded post about bleeding gums from SmileCare.",
};

const draft = (over: Partial<StoryboardDraft["scenes"][number]> = {}): StoryboardDraft => ({
  scenes: [
    {
      template: "full-bleed",
      visual: { description: "A patient smiling in a bright clinic", preferredAssetTypes: ["photo"], imagePrompt: "A smiling adult in a bright dental clinic." },
      textPosition: "bottom",
      colorScheme: "brand",
      logoPlacement: "top-right",
      textRoles: ["headline", "supporting", "cta"],
      ...over,
    },
  ],
  rationale: "",
});

describe("script stage", () => {
  it("mock is schema-valid, deterministic and uses the business, not hard-coded data", async () => {
    const a = await runScriptStage(ctx, input, { overrides: MOCK });
    const b = await runScriptStage(ctx, input, { overrides: MOCK });
    assert.equal(a.meta.mock, true);
    assert.deepEqual(a.data, b.data);
    postScriptSchema.parse(a.data);
    assert.ok(a.data.headline.length <= 40, a.data.headline);
    assert.equal(a.data.cta, "Book your visit", "CTA follows the booking goal");
    assert.ok(a.data.caption.includes(ctx.workspace.name));
    assert.ok(a.data.hashtags.every((t) => !t.startsWith("#") && !/\s/.test(t)));

    const other: Workspace = { ...ctx.workspace, name: "Crust & Co", industry: "restaurant", location: "Pune, Maharashtra", handle: "@crust", brand: { ...ctx.workspace.brand, goals: ["More online orders"], usp: "" } };
    const r = await runScriptStage({ ...ctx, workspace: other }, { topic: "our new sourdough pizza", platform: "instagram" }, { overrides: MOCK });
    assert.equal(r.data.cta, "Order now");
    assert.ok(r.data.hashtags.includes("pune"));
    assert.ok(!JSON.stringify(r.data).includes("SmileCare"));
  });

  it("injects brand, tone, language and feedback into the prompt and normalises hashtags", async () => {
    const bodies = stubLLM({ ...script, hashtags: ["#OralHealth", "# varanasi ", "dentist"] });
    const r = await runScriptStage(ctx, { ...input, tone: "witty", notes: "Free check-up camp on Sunday" }, { overrides: OPENAI, feedback: "Headline too long" });
    assert.equal(r.meta.mock, false);
    assert.deepEqual(r.data.hashtags, ["OralHealth", "varanasi", "dentist"]);
    const prompt = bodies[0].messages.map((m) => m.content).join("\n");
    for (const s of [ctx.workspace.brand.usp, ctx.workspace.brand.guidelines, "TONE: witty", "LANGUAGE: English", "Free check-up camp on Sunday", "Headline too long", input.topic]) {
      assert.ok(prompt.includes(s), `prompt includes ${s}`);
    }
  });

  it("falls back to the mock when the model returns invalid JSON", async () => {
    console.warn = () => {};
    stubLLM({ headline: "x" });
    const r = await runScriptStage(ctx, input, { overrides: OPENAI });
    assert.equal(r.meta.mock, true);
    assert.match(r.meta.fallbackReason ?? "", /validation/);
    postScriptSchema.parse(r.data);
  });
});

describe("storyboard stage", () => {
  it("mock picks a generated background with a text panel when there are no assets", async () => {
    const r = await runStoryboardStage({ workspace: ctx.workspace, input, script, assets: [] }, { overrides: MOCK });
    storyboardSchema.parse(r.data);
    const [scene] = r.data.scenes;
    assert.equal(r.data.width, 1080);
    assert.equal(r.data.height, 1350);
    assert.equal(scene.template, "split");
    assert.equal(scene.logoPlacement, "none", "demo workspace has no logo");
    assert.deepEqual(scene.textZones, [
      { role: "headline", text: script.headline },
      { role: "supporting", text: script.supportingLine },
      { role: "cta", text: script.cta },
    ]);
    assert.match(scene.visual.backgroundPrompt, /No text/);
  });

  it("mock leads with the asset the business chose", async () => {
    const assets = [asset({ id: "p1", type: "product", description: "Whitening kit" }), asset({ id: "t1", type: "team" })];
    const r = await runStoryboardStage({ workspace: ctx.workspace, input: { ...input, assetIds: ["p1"] }, script, assets }, { overrides: MOCK });
    assert.equal(r.data.scenes[0].template, "framed");
    assert.match(r.data.rationale, /product/);
  });

  it("sends templates, assets and brand to the LLM; text always comes from the script", async () => {
    const assets = [asset({ id: "t1" }), asset({ id: "g1", type: "generated", source: "generated", description: "old generated post" })];
    const bodies = stubLLM(draft({ textRoles: ["supporting"] }));
    const r = await runStoryboardStage({ workspace: ctx.workspace, input: { ...input, assetIds: ["t1"] }, script, assets }, { overrides: OPENAI });
    assert.equal(r.meta.mock, false);
    const prompt = bodies[0].messages.map((m) => m.content).join("\n");
    for (const s of ["full-bleed:", "split:", "framed:", "Dr. Mehta greeting", "chosen by the business", ctx.workspace.brand.guidelines, script.headline]) {
      assert.ok(prompt.includes(s), `prompt includes ${s}`);
    }
    assert.ok(!prompt.includes("old generated post"), "generated assets are not offered as authentic");
    assert.ok(!prompt.includes("FOLLOWERS:"), "storyboard prompt skips analytics");
    assert.deepEqual(
      r.data.scenes[0].textZones.map((z) => z.role),
      ["headline", "supporting", "cta"],
      "headline and CTA are always present",
    );
    assert.equal(r.data.scenes[0].logoPlacement, "none", "no logo uploaded");
  });
});

describe("buildStoryboard", () => {
  const withLogo: Workspace = { ...ctx.workspace, brand: { ...ctx.workspace.brand, logoAssetId: "logo-1" } };

  it("keeps the logo placement when a logo exists and drops an empty supporting line", () => {
    const sb = buildStoryboard(draft(), { ...script, supportingLine: "" }, withLogo);
    assert.equal(sb.scenes[0].logoPlacement, "top-right");
    assert.deepEqual(sb.scenes[0].textZones.map((z) => z.role), ["headline", "cta"]);
  });

  it("builds an image prompt with palette and text-free composition rules", () => {
    const full = buildBackgroundPrompt(draft().scenes[0], withLogo);
    assert.ok(full.includes("#0f766e"));
    assert.match(full, /bottom third/);
    assert.match(full, /No text, letters/);
    assert.ok(!full.includes("Never promise"), "free-text guidelines are not pasted into image prompts");
    const split = buildBackgroundPrompt(draft({ template: "split" }).scenes[0], withLogo);
    assert.doesNotMatch(split, /third of the frame/);
  });
});
