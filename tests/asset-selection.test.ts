/**
 * Asset-selection stage: rule filtering and scoring, the business's own pick, the LLM shortlist
 * (stubbed at `fetch`) and fallback to the rule choice. No network.
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { getDemoDataset } from "../src/lib/demo/seed";
import { keywords, rankAssets, runAssetSelectionStage, slotFit } from "../src/lib/pipeline/stages/asset-selection";
import { assetSelectionSchema, type Scene, type Storyboard } from "../src/lib/pipeline/schemas";
import type { Asset, GenerationInput, Workspace } from "../src/lib/types";

const { workspace } = getDemoDataset();
const withLogo: Workspace = { ...workspace, brand: { ...workspace.brand, logoAssetId: "logo-1" } };
const MOCK = { provider: "mock" as const };
const OPENAI = { provider: "openai", apiKey: "test-key", baseUrl: "https://llm.test/v1" };
const input: GenerationInput = { topic: "why gums bleed while brushing", platform: "instagram" };

const realFetch = globalThis.fetch;
const realWarn = console.warn;
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
});

function stubLLM(content: unknown) {
  const bodies: { messages: { role: string; content: string }[] }[] = [];
  globalThis.fetch = (async (_url: string | URL, init: RequestInit = {}) => {
    bodies.push(JSON.parse(String(init.body)));
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
  }) as typeof fetch;
  return bodies;
}

function asset(over: Partial<Asset>): Asset {
  return {
    id: "a1",
    workspaceId: workspace.id,
    type: "photo",
    source: "upload",
    storagePath: "x",
    mimeType: "image/jpeg",
    width: 1600,
    height: 2000,
    bytes: 1,
    durationSec: null,
    posterPath: null,
    description: "",
    tags: [],
    attribution: null,
    usageCount: 0,
    lastUsedAt: null,
    createdAt: "2026-10-01T00:00:00.000Z",
    ...over,
  };
}

function scene(over: Partial<Scene> = {}): Scene {
  return {
    id: "scene-1",
    durationSec: null,
    template: "full-bleed",
    visual: {
      description: "A dentist showing a patient how to brush along the gum line",
      preferredAssetTypes: ["photo", "team"],
      imagePrompt: "A dentist demonstrating brushing.",
      backgroundPrompt: "A dentist demonstrating brushing. No text.",
    },
    textPosition: "bottom",
    colorScheme: "brand",
    logoPlacement: "top-left",
    textZones: [{ role: "headline", text: "Bleeding gums aren't normal" }],
    ...over,
  };
}

const storyboard = (s: Partial<Scene> = {}): Storyboard => ({ format: "image_post", width: 1080, height: 1350, scenes: [scene(s)], endCard: null, rationale: "" });

const brushing = asset({ id: "brush", description: "Dr. Mehta showing a patient how to brush", tags: ["gums", "brushing"] });
const reception = asset({ id: "recep", description: "Our reception desk", tags: ["clinic"] });
const tiny = asset({ id: "tiny", description: "Brushing gums close-up", width: 400, height: 500 });

describe("asset-selection rules", () => {
  it("keywords drop stopwords and naive plurals", () => {
    assert.deepEqual([...keywords("Why the gums bleed while brushing")], ["gum", "bleed", "brushing"]);
  });

  it("measures upscale and crop against the template slot", () => {
    assert.equal(slotFit(asset({ width: 1080, height: 1350 }), { template: "full-bleed" }).kept, 1);
    const wide = slotFit(asset({ width: 1920, height: 1080 }), { template: "full-bleed" });
    assert.ok(wide.kept < 0.5);
    assert.equal(slotFit(asset({ width: 540, height: 675 }), { template: "full-bleed" }).upscale, 2);
  });

  it("filters out logos, generated, non-image and too-small assets; ranks relevant ones first", () => {
    const assets = [
      reception,
      brushing,
      tiny,
      asset({ id: "logo", type: "logo" }),
      asset({ id: "gen", type: "generated", source: "generated", description: "brushing gums" }),
      asset({ id: "vid", type: "video", mimeType: "video/mp4" }),
    ];
    const { shortlist } = rankAssets(scene(), input, assets);
    assert.deepEqual(shortlist.map((c) => c.asset.id), ["brush", "recep"]);
    assert.ok(shortlist[0].relevance > 0);
    assert.equal(shortlist[1].relevance, 0);
  });

  it("small images are fine for smaller slots", () => {
    const small = asset({ id: "s", width: 700, height: 560 });
    assert.equal(rankAssets(scene(), input, [small]).shortlist.length, 0);
    assert.equal(rankAssets(scene({ template: "framed" }), input, [small]).shortlist.length, 1);
  });

  it("penalises heavily used assets", () => {
    const fresh = asset({ id: "fresh", description: "Our clinic team" });
    const worn = asset({ id: "worn", description: "Our clinic team", usageCount: 4 });
    assert.deepEqual(rankAssets(scene(), input, [worn, fresh]).shortlist.map((c) => c.asset.id), ["fresh", "worn"]);
  });
});

describe("asset-selection stage", () => {
  it("generates without calling a model when nothing is usable", async () => {
    globalThis.fetch = (() => assert.fail("no LLM call expected")) as typeof fetch;
    const r = await runAssetSelectionStage({ workspace, input, storyboard: storyboard(), assets: [tiny] }, { overrides: OPENAI });
    assert.equal(r.meta, null);
    const [s] = r.data.scenes;
    assert.equal(s.source, "generate");
    assert.equal(s.method, "rules");
    assert.match(s.reason, /large enough/);
  });

  it("uses the asset the business picked, even when small, and skips the model", async () => {
    globalThis.fetch = (() => assert.fail("no LLM call expected")) as typeof fetch;
    const r = await runAssetSelectionStage(
      { workspace, input: { ...input, assetIds: ["missing", "tiny"] }, storyboard: storyboard(), assets: [brushing, tiny] },
      { overrides: OPENAI },
    );
    const [s] = r.data.scenes;
    assert.equal(s.assetId, "tiny");
    assert.equal(s.method, "user");
    assert.match(s.reason, /low-resolution/);
  });

  it("mock picks the best-ranked authentic asset and resolves the logo", async () => {
    const r = await runAssetSelectionStage({ workspace: withLogo, input, storyboard: storyboard(), assets: [reception, brushing, asset({ id: "logo-1", type: "logo" })] }, { overrides: MOCK });
    assetSelectionSchema.parse(r.data);
    assert.equal(r.meta?.mock, true);
    assert.equal(r.data.scenes[0].assetId, "brush");
    assert.equal(r.data.scenes[0].method, "rules");
    assert.equal(r.data.logoAssetId, "logo-1");
  });

  it("mock generates when the only asset is an unrelated, unrequested type", async () => {
    const flyer = asset({ id: "flyer", type: "marketing", description: "Diwali discount flyer" });
    const r = await runAssetSelectionStage({ workspace, input, storyboard: storyboard({ logoPlacement: "none" }), assets: [flyer] }, { overrides: MOCK });
    assert.equal(r.data.scenes[0].source, "generate");
    assert.equal(r.data.logoAssetId, null);
  });

  it("sends a keyed shortlist to the LLM and maps its choice back to the asset id", async () => {
    const bodies = stubLLM({ choice: "A2", reason: "The reception photo shows the clinic." });
    const r = await runAssetSelectionStage({ workspace, input, storyboard: storyboard(), assets: [reception, brushing] }, { overrides: OPENAI, feedback: "Wrong subject" });
    const prompt = bodies[0].messages.map((m) => m.content).join("\n");
    for (const s of ["A1: photo, portrait", "Dr. Mehta showing", "[clinic]", input.topic, "Wrong subject"]) assert.ok(prompt.includes(s), `prompt includes ${s}`);
    assert.ok(!prompt.includes("brush,") && !prompt.includes('"recep"'), "real ids are not sent");
    const [s] = r.data.scenes;
    assert.equal(s.method, "llm");
    assert.equal(s.assetId, "recep");
    assert.deepEqual(s.candidates.map((c) => c.assetId), ["brush", "recep"]);
  });

  it("LLM may choose to generate", async () => {
    stubLLM({ choice: "generate", reason: "Neither photo relates to gum health." });
    const r = await runAssetSelectionStage({ workspace, input, storyboard: storyboard(), assets: [reception] }, { overrides: OPENAI });
    assert.equal(r.data.scenes[0].source, "generate");
    assert.equal(r.data.scenes[0].method, "llm");
  });

  it("an unknown key from the LLM falls back to the rule choice", async () => {
    console.warn = () => {};
    stubLLM({ choice: "A9", reason: "Made-up asset." });
    const r = await runAssetSelectionStage({ workspace, input, storyboard: storyboard(), assets: [reception, brushing] }, { overrides: OPENAI });
    assert.equal(r.meta?.mock, true);
    assert.match(r.meta?.fallbackReason ?? "", /validation/);
    assert.equal(r.data.scenes[0].assetId, "brush");
    assert.equal(r.data.scenes[0].method, "rules");
  });
});
