import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { StaticRepository } from "../src/lib/data/static-repository";
import { DEFAULT_BRAND, type AssetInput } from "../src/lib/types";
import { parseWorkspaceProfileForm, profileToWorkspaceUpdate } from "../src/lib/workspace/profile";

function profileForm(overrides: Record<string, string | string[]> = {}) {
  const fields: Record<string, string | string[]> = {
    name: "Asha Bakery",
    handle: "ashabakes",
    industry: "restaurant",
    location: "Pune, India",
    description: "Neighbourhood bakery",
    services: "Custom cakes\nCookies, Breads\n\n",
    targetAudience: "Families in Kothrud",
    usp: "Eggless options",
    goals: "More orders",
    tone: "friendly",
    language: "English",
    colors: ["#AA3300", "#ffffff"],
    headingFont: "Poppins",
    bodyFont: "Inter",
    guidelines: "",
    ...overrides,
  };
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const item of Array.isArray(v) ? v : [v]) fd.append(k, item);
  return fd;
}

const logo: AssetInput = {
  type: "logo",
  source: "upload",
  storagePath: "ws/logo.png",
  mimeType: "image/png",
  width: 512,
  height: 512,
  bytes: 2048,
  description: "Logo",
  tags: [],
  attribution: null,
};

describe("Workspace brand profile", () => {
  it("parses the settings form into a workspace update", () => {
    const parsed = parseWorkspaceProfileForm(profileForm());
    assert.ok(parsed.success);
    const update = profileToWorkspaceUpdate(parsed.data);
    assert.equal(update.handle, "@ashabakes");
    assert.deepEqual(update.brand?.services, ["Custom cakes", "Cookies", "Breads"]);
    assert.deepEqual(update.brand?.colors, ["#aa3300", "#ffffff"]);
  });

  it("takes the video voice and music switch from the form", () => {
    const defaults = parseWorkspaceProfileForm(profileForm());
    assert.ok(defaults.success);
    assert.equal(profileToWorkspaceUpdate(defaults.data).brand?.voice, "", "no voice chosen = match the tone");
    assert.equal(profileToWorkspaceUpdate(defaults.data).brand?.musicEnabled, false, "an unticked checkbox posts nothing");

    const chosen = profileForm({ voice: "Kore", musicEnabled: "on" });
    const parsed = parseWorkspaceProfileForm(chosen);
    assert.ok(parsed.success);
    assert.equal(profileToWorkspaceUpdate(parsed.data).brand?.voice, "Kore");
    assert.equal(profileToWorkspaceUpdate(parsed.data).brand?.musicEnabled, true);
  });

  it("rejects a voice that is not on the list", () => {
    assert.equal(parseWorkspaceProfileForm(profileForm({ voice: "Morgan" })).success, false);
  });

  it("rejects invalid colours and unknown fonts", () => {
    assert.equal(parseWorkspaceProfileForm(profileForm({ colors: ["red"] })).success, false);
    assert.equal(parseWorkspaceProfileForm(profileForm({ headingFont: "Comic Sans" })).success, false);
  });

  it("defaults the brand on create and merges partial brand updates", async () => {
    const repo = new StaticRepository();
    const ws = await repo.createWorkspace("usr_a", {
      name: "A",
      industry: "fitness",
      location: "Delhi",
      description: "Gym",
      handle: "@a",
      followers: 0,
      platforms: ["instagram"],
      timezone: "Asia/Kolkata",
    });
    assert.deepEqual(ws.brand, DEFAULT_BRAND);
    const updated = await repo.updateWorkspace(ws.id, { brand: { colors: ["#000000"] } });
    assert.deepEqual(updated.brand.colors, ["#000000"]);
    assert.equal(updated.brand.headingFont, DEFAULT_BRAND.headingFont);
  });
});

describe("Assets and generations are workspace-scoped", () => {
  it("does not expose one workspace's assets to another", async () => {
    const repo = new StaticRepository();
    const asset = await repo.createAsset("ws_a", logo);
    assert.equal((await repo.listAssets("ws_a", { type: "logo" })).length, 1);
    assert.equal((await repo.listAssets("ws_a", { type: "photo" })).length, 0);
    assert.equal(await repo.getAsset("ws_b", asset.id), null);
    assert.equal(await repo.updateAsset("ws_b", asset.id, { description: "x" }), null);
    await repo.deleteAsset("ws_b", asset.id);
    assert.ok(await repo.getAsset("ws_a", asset.id));

    await repo.markAssetsUsed("ws_a", [asset.id]);
    const used = await repo.getAsset("ws_a", asset.id);
    assert.equal(used?.usageCount, 1);
    assert.ok(used?.lastUsedAt);
  });

  it("creates, updates and isolates generations", async () => {
    const repo = new StaticRepository();
    const gen = await repo.createGeneration("ws_a", { format: "image_post", input: { topic: "Diwali offer", platform: "instagram" } });
    assert.equal(gen.status, "queued");
    assert.equal(gen.version, 1);

    const updated = await repo.updateGeneration("ws_a", gen.id, {
      status: "running",
      currentStage: "script",
      stages: { script: { status: "running", costUsd: 0, latencyMs: 0, attempts: 1 } },
    });
    assert.equal(updated?.currentStage, "script");
    assert.equal(await repo.getGeneration("ws_b", gen.id), null);
    assert.equal(await repo.updateGeneration("ws_b", gen.id, { status: "failed" }), null);
    assert.equal((await repo.listGenerations("ws_a")).length, 1);
    assert.equal((await repo.listGenerations("ws_b")).length, 0);
  });
});
