/**
 * End-to-end generation pipeline with offline providers: business profile + assets + topic →
 * stored, branded 1080×1350 post. Covers the orchestrator (stage records, QC routing with a stubbed
 * LLM, copy-only rewrites), regeneration (edits, different photo, restart from a stage) and stale
 * jobs. Local storage in a temp dir; `fetch` is stubbed so nothing touches the network.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import sharp from "sharp";
import { readImageInfo } from "../src/lib/assets/image-info";
import { uploadImageAsset } from "../src/lib/assets/service";
import { getRepository } from "../src/lib/data";
import { MAX_QC_ROUNDS, createRegeneration, failIfStale, runGeneration } from "../src/lib/pipeline/orchestrator";
import { assetSelectionSchema, compositionSchema, postScriptSchema, qualityReportSchema, storyboardSchema } from "../src/lib/pipeline/schemas";
import { getStorage } from "../src/lib/storage";
import type { Workspace } from "../src/lib/types";

// Read lazily by the modules above, so setting them here (after imports) is in time.
const tmp = mkdtempSync(path.join(tmpdir(), "sitare-pipeline-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.IMAGE_PROVIDER = "mock";
delete process.env.AI_PROVIDER;
for (const k of ["AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"]) delete process.env[k];

const realFetch = globalThis.fetch;
const realWarn = console.warn;
const realError = console.error;

/** No network: fonts fail (fallback font is used), anything else is a test bug. */
function offlineFetch() {
  globalThis.fetch = (async (url: string | URL) => {
    if (String(url).includes("fonts.g")) return new Response("offline", { status: 503 });
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
}

before(() => {
  offlineFetch();
  console.warn = () => undefined;
});
afterEach(() => offlineFetch());
after(async () => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  console.error = realError;
  await rm(tmp, { recursive: true, force: true });
});

async function photo(width: number, height: number, color: string) {
  return new Uint8Array(await sharp({ create: { width, height, channels: 3, background: color } }).jpeg().toBuffer());
}

async function setupWorkspace(withPhoto: boolean): Promise<{ ws: Workspace; photoId: string | null; logoId: string }> {
  const repo = await getRepository();
  let ws = await repo.createWorkspace(`usr_${Math.random()}`, {
    name: "SmileCare Dental",
    industry: "dental",
    location: "Varanasi, Uttar Pradesh",
    description: "Family dental clinic",
    handle: "@smilecare",
    followers: 1000,
    platforms: ["instagram"],
    timezone: "Asia/Kolkata",
  } as never);
  const logoPng = new Uint8Array(await sharp({ create: { width: 400, height: 160, channels: 4, background: "#0f766e" } }).png().toBuffer());
  const logo = await uploadImageAsset(ws.id, logoPng, { type: "logo", description: "Logo", tags: [] });
  ws = await repo.updateWorkspace(ws.id, {
    brand: { colors: ["#0f766e", "#f59e0b"], usp: "Painless dentistry with same-day appointments", goals: ["More appointment bookings"], logoAssetId: logo.id },
  });
  let photoId: string | null = null;
  if (withPhoto) {
    const p = await uploadImageAsset(ws.id, await photo(1600, 2000, "#d9e4ea"), {
      type: "photo",
      description: "Dentist explaining gum care to a patient in our clinic",
      tags: ["gums", "dentist", "clinic"],
    });
    photoId = p.id;
  }
  return { ws, photoId, logoId: logo.id };
}

const input = { topic: "Why gums bleed while brushing", platform: "instagram" as const };

describe("Generation pipeline (offline)", () => {
  it("turns profile + assets + topic into a stored, branded 1080×1350 post", async () => {
    const repo = await getRepository();
    const { ws, photoId, logoId } = await setupWorkspace(true);
    const gen = await repo.createGeneration(ws.id, { format: "image_post", input });

    const done = await runGeneration(ws.id, gen.id);
    assert.ok(done);
    assert.equal(done.status, "completed", done.error ?? "");
    assert.equal(done.currentStage, null);
    assert.ok(done.completedAt);

    for (const s of ["script", "storyboard", "asset_selection", "composition", "quality_check"] as const) {
      assert.equal(done.stages[s]?.status, "completed", s);
      assert.equal(done.stages[s]?.attempts, 1, s);
    }
    // The business photo was chosen, so nothing was generated.
    assert.equal(done.stages.image_generation?.status, "skipped");
    const selection = assetSelectionSchema.parse(done.stages.asset_selection?.output);
    assert.equal(selection.scenes[0].assetId, photoId);
    assert.equal(selection.logoAssetId, logoId);

    const composition = compositionSchema.parse(done.stages.composition?.output);
    assert.equal(done.outputAssetId, composition.assetId);
    assert.equal(composition.report.logoPlaced, true);
    assert.ok(composition.report.textContrast >= 4.5, `contrast ${composition.report.textContrast}`);

    const asset = await repo.getAsset(ws.id, composition.assetId);
    assert.equal(asset?.type, "generated");
    assert.equal(asset?.source, "generated");
    const bytes = await (await getStorage()).get(asset!.storagePath);
    assert.deepEqual(readImageInfo(bytes!), { mimeType: "image/jpeg", width: 1080, height: 1350 });

    const qc = qualityReportSchema.parse(done.stages.quality_check?.output);
    assert.equal(qc.passed, true, JSON.stringify(qc.checks.filter((c) => c.status === "fail")));
    assert.equal(qc.retryStage, null);
    assert.equal(qc.checks.find((c) => c.id === "fonts")?.status, "warn", "offline fonts are reported");
    assert.equal(qc.checks.find((c) => c.id === "text_accuracy")?.status, "pass");

    const used = await repo.getAsset(ws.id, photoId!);
    assert.equal(used?.usageCount, 1, "chosen photo is marked used");
  });

  it("generates a background when the business has no usable photo", async () => {
    const repo = await getRepository();
    const { ws } = await setupWorkspace(false);
    const gen = await repo.createGeneration(ws.id, { format: "image_post", input });
    const done = await runGeneration(ws.id, gen.id);

    assert.equal(done?.status, "completed", done?.error ?? "");
    const img = done!.stages.image_generation!;
    assert.equal(img.status, "completed");
    assert.equal(img.provider, "mock");
    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.checks.find((c) => c.id === "image_source")?.status, "warn", "placeholder background is flagged");
  });

  it("routes a QC copy failure back to the script and keeps the layout and image", async () => {
    const repo = await getRepository();
    const { ws } = await setupWorkspace(false);
    const gen = await repo.createGeneration(ws.id, { format: "image_post", input });

    const calls: string[] = [];
    let scripts = 0;
    let reviews = 0;
    globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
      if (String(url).includes("fonts.g")) return new Response("offline", { status: 503 });
      const prompt: string = JSON.parse(String(init.body)).messages.at(-1).content;
      const reply = (o: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(o) } }], usage: { prompt_tokens: 1000, completion_tokens: 200 } });
      if (prompt.startsWith("Write the copy")) {
        calls.push("script");
        scripts++;
        return reply({
          headline: scripts === 1 ? "Bleeding gums? Guaranteed fix" : "Bleeding gums? Here's why",
          supportingLine: "Gentle check-ups catch gum problems early.",
          cta: "Book your visit",
          caption: "Bleeding gums are common, and usually an early sign of gum inflammation. Here is what helps.",
          hashtags: ["gumhealth", "varanasidentist", "dentalcare"],
          altText: "A branded post about bleeding gums.",
        });
      }
      if (prompt.startsWith("You are art-directing")) {
        calls.push("storyboard");
        return reply({
          scenes: [
            {
              template: "full-bleed",
              visual: { description: "A calm dental clinic chair by a window", preferredAssetTypes: ["photo"], imagePrompt: "A calm, bright dental clinic with a chair by a window" },
              textPosition: "bottom",
              colorScheme: "brand",
              logoPlacement: "top-left",
              textRoles: ["headline", "supporting", "cta"],
            },
          ],
          rationale: "Calm clinic visual.",
        });
      }
      if (prompt.startsWith("You are the final reviewer")) {
        calls.push("review");
        reviews++;
        const issues = reviews === 1 ? [{ severity: "major", stage: "script", problem: "Promises a guaranteed result.", fix: "Remove 'Guaranteed' from the headline." }] : [];
        return reply({ scores: { relevance: 5, brand: 4, clarity: 5, safety: reviews === 1 ? 2 : 5 }, issues });
      }
      throw new Error(`unexpected prompt: ${prompt.slice(0, 60)}`);
    }) as typeof fetch;

    const done = await runGeneration(ws.id, gen.id, { overrides: { provider: "openai", apiKey: "test-key", model: "gpt-5", baseUrl: "https://llm.test/v1" } });
    assert.equal(done?.status, "completed", done?.error ?? "");
    assert.deepEqual(calls, ["script", "storyboard", "review", "script", "review"], "storyboard is not re-run for a copy fix");

    const s = done!.stages;
    assert.equal(s.script?.attempts, 2);
    assert.equal(s.storyboard?.attempts, 1);
    assert.equal(s.image_generation?.attempts, 1, "no second image is paid for");
    assert.equal(s.composition?.attempts, 2);
    assert.equal(s.quality_check?.attempts, 2);

    const script = postScriptSchema.parse(s.script?.output);
    assert.equal(script.headline, "Bleeding gums? Here's why");
    const storyboard = storyboardSchema.parse(s.storyboard?.output);
    assert.equal(storyboard.scenes[0].textZones[0].text, script.headline, "storyboard re-typeset with the new copy");
    assert.equal(qualityReportSchema.parse(s.quality_check?.output).passed, true);

    // LLM cost is tracked (gpt-5 list price: 1000 in + 200 out per call, 5 calls).
    assert.ok(done!.costUsd > 0);
    assert.ok(Math.abs(done!.costUsd - 5 * (1000 * 1.25 + 200 * 10) / 1e6) < 1e-9, String(done!.costUsd));

    // Only the final post remains; the rejected composition was deleted.
    const generated = (await repo.listAssets(ws.id)).filter((a) => a.type === "generated");
    assert.equal(generated.length, 1);
    assert.equal(generated[0].id, done!.outputAssetId);
  });

  it(`delivers with its report after ${MAX_QC_ROUNDS} rejected rounds`, async () => {
    const repo = await getRepository();
    const { ws } = await setupWorkspace(true);
    const gen = await repo.createGeneration(ws.id, { format: "image_post", input });
    let reviews = 0;
    globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
      if (String(url).includes("fonts.g")) return new Response("offline", { status: 503 });
      const prompt: string = JSON.parse(String(init.body)).messages.at(-1).content;
      if (!prompt.startsWith("You are the final reviewer")) return new Response("down", { status: 500 }); // other stages fall back to mock
      reviews++;
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ scores: { relevance: 2, brand: 3, clarity: 4, safety: 5 }, issues: [{ severity: "major", stage: "script", problem: "Off-topic.", fix: "Talk about gums." }] }) } }],
      });
    }) as typeof fetch;

    const done = await runGeneration(ws.id, gen.id, { overrides: { provider: "openai", apiKey: "k", baseUrl: "https://llm.test/v1" } });
    assert.equal(done?.status, "completed");
    assert.equal(reviews, MAX_QC_ROUNDS + 1);
    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.passed, false);
    assert.equal(qc.retryStage, "script");
    assert.ok(done!.outputAssetId, "the post is still delivered for the business to judge");
  });

  it("marks a failed stage and the job as failed", async () => {
    const repo = await getRepository();
    const { ws, photoId } = await setupWorkspace(true);
    const gen = await repo.createGeneration(ws.id, { format: "image_post", input: { ...input, assetIds: [photoId!] } });
    // Remove the photo's file but keep its row: composition cannot read it.
    const photoAsset = await repo.getAsset(ws.id, photoId!);
    await (await getStorage()).delete(photoAsset!.storagePath);
    console.error = () => undefined;

    const done = await runGeneration(ws.id, gen.id);
    console.error = realError;
    assert.equal(done?.status, "failed");
    assert.equal(done?.currentStage, "composition");
    assert.equal(done?.stages.composition?.status, "failed");
    assert.match(done?.error ?? "", /no longer exists/);
  });
});

describe("Regeneration", () => {
  it("re-typesets edited text on the same image as a new version", async () => {
    const repo = await getRepository();
    const { ws } = await setupWorkspace(true);
    const v1 = (await runGeneration(ws.id, (await repo.createGeneration(ws.id, { format: "image_post", input })).id))!;

    const v2draft = await createRegeneration(ws.id, v1.id, { fromStage: "script", edits: { headline: "Healthy gums, happy smile" } });
    assert.equal(v2draft.parentId, v1.id);
    assert.equal(v2draft.version, 2);
    assert.equal(v2draft.stages.composition, undefined, "restarts from composition");

    const v2 = (await runGeneration(ws.id, v2draft.id))!;
    assert.equal(v2.status, "completed", v2.error ?? "");
    assert.equal(postScriptSchema.parse(v2.stages.script?.output).headline, "Healthy gums, happy smile");
    assert.equal(storyboardSchema.parse(v2.stages.storyboard?.output).scenes[0].textZones[0].text, "Healthy gums, happy smile");
    assert.equal(v2.stages.storyboard?.attempts, 1, "copied, not re-run");
    assert.notEqual(v2.outputAssetId, v1.outputAssetId);

    // The source version is untouched and its post still exists.
    const v1again = await repo.getGeneration(ws.id, v1.id);
    assert.equal(v1again?.outputAssetId, v1.outputAssetId);
    assert.ok(await repo.getAsset(ws.id, v1.outputAssetId!));
  });

  it("rejects invalid edits and versions that are still running", async () => {
    const repo = await getRepository();
    const { ws } = await setupWorkspace(true);
    const v1 = (await runGeneration(ws.id, (await repo.createGeneration(ws.id, { format: "image_post", input })).id))!;
    await assert.rejects(createRegeneration(ws.id, v1.id, { fromStage: "script", edits: { headline: "" } }), /headline/);
    const running = await repo.createGeneration(ws.id, { format: "image_post", input });
    await assert.rejects(createRegeneration(ws.id, running.id, { fromStage: "script" }), /still being generated/);
  });

  it("uses a different photo on request (falls back to a generated background)", async () => {
    const repo = await getRepository();
    const { ws, photoId } = await setupWorkspace(true);
    const v1 = (await runGeneration(ws.id, (await repo.createGeneration(ws.id, { format: "image_post", input })).id))!;
    assert.equal(assetSelectionSchema.parse(v1.stages.asset_selection?.output).scenes[0].assetId, photoId);

    const v2 = (await runGeneration(ws.id, (await createRegeneration(ws.id, v1.id, { fromStage: "asset_selection", differentPhoto: true })).id))!;
    assert.equal(v2.status, "completed", v2.error ?? "");
    assert.deepEqual(v2.input.excludeAssetIds, [photoId]);
    assert.equal(assetSelectionSchema.parse(v2.stages.asset_selection?.output).scenes[0].source, "generate");
    assert.equal(v2.stages.image_generation?.status, "completed");
    assert.equal(v2.stages.script?.attempts, 1, "copy is kept");
  });

  it("restarting after an unfinished stage restarts from that stage", async () => {
    const repo = await getRepository();
    const { ws } = await setupWorkspace(true);
    const failed = await repo.createGeneration(ws.id, { format: "image_post", input });
    await repo.updateGeneration(ws.id, failed.id, { status: "failed", stages: { script: { status: "completed", output: {}, costUsd: 0, latencyMs: 0, attempts: 1 } } });
    const v2 = await createRegeneration(ws.id, failed.id, { fromStage: "composition" });
    assert.deepEqual(Object.keys(v2.stages), ["script"], "only finished stages are copied");
  });
});

describe("Job health", () => {
  it("fails jobs that stopped updating", async () => {
    const repo = await getRepository();
    const { ws } = await setupWorkspace(false);
    const gen = await repo.createGeneration(ws.id, { format: "image_post", input });
    assert.equal((await failIfStale(gen)).status, "queued", "fresh jobs are left alone");
    const stale = await failIfStale(gen, Date.now() + 11 * 60_000);
    assert.equal(stale.status, "failed");
    assert.match(stale.error ?? "", /stopped responding/);
  });

  it("keeps a finished post when the database connection drops while saving it", async () => {
    const repo = await getRepository();
    const { ws } = await setupWorkspace(false);
    const gen = await repo.createGeneration(ws.id, { format: "image_post", input });
    const update = repo.updateGeneration;
    let dropped = 0;
    repo.updateGeneration = function (...args: Parameters<typeof update>) {
      if (args[2].status === "completed" && !dropped++) return Promise.reject(Object.assign(new Error("Can't reach database server at `db.test:6543`"), { code: "P1001" }));
      return update.apply(this, args);
    };
    try {
      const done = await runGeneration(ws.id, gen.id);
      assert.equal(done?.status, "completed", done?.error ?? "");
      assert.equal(dropped, 2, "saved on the retry");
      assert.equal((await repo.getGeneration(ws.id, gen.id))?.status, "completed");
    } finally {
      repo.updateGeneration = update;
    }
  });
});
