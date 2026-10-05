/**
 * End-to-end generation with mock providers: orchestrator, composer, quality check, QC retry
 * routing, regeneration from a stage and stale-job detection. No network (fonts and LLM stubbed).
 */
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";

const realFetch = globalThis.fetch;
const realWarn = console.warn;
let dir = "";

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "sitare-gen-"));
  process.env.STORAGE_DRIVER = "local";
  process.env.STORAGE_LOCAL_DIR = dir;
  process.env.AI_PROVIDER = "mock";
  process.env.IMAGE_PROVIDER = "mock";
  process.env.COMPOSER_REMOTE_FONTS = "false";
  delete process.env.DATABASE_URL;
});
after(async () => {
  await rm(dir, { recursive: true, force: true });
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
});

const WS = "ws_smilecare";
const input = { topic: "Why your gums bleed while brushing", platform: "instagram" as const };

async function load() {
  const orchestrator = await import("../src/lib/pipeline/orchestrator");
  const { getRepository } = await import("../src/lib/data");
  const { getStorage } = await import("../src/lib/storage");
  const { readImageInfo } = await import("../src/lib/assets/image-info");
  return { ...orchestrator, repo: await getRepository(), storage: await getStorage(), readImageInfo };
}

describe("generation orchestrator", () => {
  it("runs every stage and delivers a 1080×1350 branded PNG", async () => {
    const { createGenerationJob, runGeneration, repo, storage, readImageInfo } = await load();
    const job = await createGenerationJob(WS, null, input);
    assert.equal(job.status, "queued");
    const done = await runGeneration(WS, job.id);

    assert.equal(done.status, "completed", done.error ?? "");
    assert.ok(done.outputAssetId);
    for (const s of ["script", "storyboard", "asset_selection", "image_generation", "composition", "quality_check"] as const) {
      assert.ok(["completed", "skipped"].includes(done.stages[s]!.status), `${s} is ${done.stages[s]!.status}`);
      assert.ok(done.stages[s]!.attempts >= 1);
    }
    const asset = await repo.getAsset(WS, done.outputAssetId!);
    assert.equal(asset?.type, "generated");
    assert.equal(asset?.source, "generated");
    const bytes = await storage.get(asset!.storagePath);
    assert.deepEqual({ ...readImageInfo(bytes!) }, { mimeType: "image/png", width: 1080, height: 1350 });
    const qc = done.stages.quality_check!.output as { passed: boolean };
    assert.equal(qc.passed, true);
  });

  it("routes a quality failure back to the script stage with feedback", async () => {
    const { createGenerationJob, runGeneration } = await load();
    console.warn = () => undefined;
    let scriptCalls = 0;
    const feedbacks: string[] = [];
    globalThis.fetch = (async (_url: string | URL, init: RequestInit = {}) => {
      const body = JSON.parse(String(init.body)) as { messages: { content: string }[] };
      const prompt = body.messages.map((m) => m.content).join("\n");
      let content: unknown;
      if (prompt.includes("Write the copy")) {
        scriptCalls++;
        if (prompt.includes("was rejected")) feedbacks.push(prompt);
        content = {
          headline: scriptCalls === 1 ? "This headline is far too long to sit nicely on the post image" : "Bleeding gums? Read this",
          supportingLine: "Gentle care that finds the cause, not just the symptom.",
          cta: "Book your visit",
          caption: "Bleeding gums are common but never normal. Most of the time it is early gum disease, which is reversible with the right brushing, flossing and a professional clean. Book your visit and we will check what is going on.",
          hashtags: ["gumhealth", "dentalcare", "varanasi"],
          altText: "A branded post about bleeding gums.",
        };
      } else if (prompt.includes("brand editor")) {
        content = { issues: [] };
      } else {
        content = {
          scenes: [{ template: "split", visual: { description: "A calm dentist explaining gum care", preferredAssetTypes: ["team"], imagePrompt: "dentist explaining gum care to a patient" }, textPosition: "bottom", colorScheme: "brand", logoPlacement: "none", textRoles: ["headline", "supporting", "cta"] }],
          rationale: "Split keeps the text readable.",
        };
      }
      return Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
    }) as typeof fetch;

    const job = await createGenerationJob(WS, null, input);
    const done = await runGeneration(WS, job.id, { overrides: { provider: "openai", apiKey: "k", baseUrl: "https://llm.test/v1" } });
    assert.equal(done.status, "completed", done.error ?? "");
    assert.equal(scriptCalls, 2);
    assert.equal(done.stages.script!.attempts, 2);
    assert.match(feedbacks[0], /Headline is \d+ characters/);
    assert.equal((done.stages.script!.output as { headline: string }).headline, "Bleeding gums? Read this");
    assert.equal(done.error, null);
  });

  it("regenerates from a stage as a new version, keeping the parent intact", async () => {
    const { createGenerationJob, createRegeneration, runGeneration, repo } = await load();
    const parent = await runGeneration(WS, (await createGenerationJob(WS, null, input)).id);
    const child = await createRegeneration(WS, null, parent.id, "composition");
    assert.equal(child.parentId, parent.id);
    assert.equal(child.version, parent.version + 1);
    assert.deepEqual(child.stages.script!.output, parent.stages.script!.output);
    assert.equal(child.stages.composition!.status, "pending");

    const done = await runGeneration(WS, child.id);
    assert.equal(done.status, "completed");
    assert.notEqual(done.outputAssetId, parent.outputAssetId);
    assert.equal(done.stages.script!.attempts, 0, "script was reused, not re-run");
    assert.ok(await repo.getAsset(WS, parent.outputAssetId!), "parent output still exists");
  });

  it("marks a job that stopped updating as failed", async () => {
    const { createGenerationJob, failIfStale, repo } = await load();
    const job = await createGenerationJob(WS, null, input);
    await repo.updateGeneration(WS, job.id, { status: "running", currentStage: "image_generation" });
    const fresh = (await repo.getGeneration(WS, job.id))!;
    assert.equal((await failIfStale(fresh)).status, "running");
    const old = { ...fresh, updatedAt: new Date(Date.now() - 10 * 60_000).toISOString() };
    const failed = await failIfStale(old);
    assert.equal(failed.status, "failed");
    assert.equal(failed.stages.image_generation!.status, "failed");
  });
});

describe("quality check rules", () => {
  it("flags copy, claims and contrast and routes to the owning stage", async () => {
    const { deterministicChecks, buildReport } = await import("../src/lib/pipeline/stages/quality-check");
    const { getDemoDataset } = await import("../src/lib/demo/seed");
    const { workspace } = getDemoDataset();
    const scene = {
      id: "s1",
      durationSec: null,
      template: "split" as const,
      visual: { description: "a dentist at work", preferredAssetTypes: [], imagePrompt: "a dentist at work", backgroundPrompt: "a dentist at work" },
      textPosition: "bottom" as const,
      colorScheme: "brand" as const,
      logoPlacement: "none" as const,
      textZones: [{ role: "headline" as const, text: "x" }],
    };
    const script = {
      headline: "Guaranteed white teeth in one visit 😁",
      supportingLine: "",
      cta: "Book",
      caption: "Short caption.",
      hashtags: ["a1", "b2", "c3"],
      altText: "alt text here",
    };
    const issues = deterministicChecks({ workspace, input, script, scene, composition: { width: 1080, height: 1350, contrast: 2 } });
    const checks = issues.map((i) => i.check);
    for (const c of ["emoji_on_image", "risky_claim", "cta_missing", "contrast", "caption_short"]) assert.ok(checks.includes(c), c);
    const report = buildReport(issues, "rules");
    assert.equal(report.passed, false);
    assert.equal(report.retryFrom, "script");
  });

  it("computes WCAG contrast and picks readable text", async () => {
    const { contrastRatio, readableOn, brandPalette } = await import("../src/lib/pipeline/compose/colors");
    assert.equal(contrastRatio("#ffffff", "#000000"), 21);
    assert.equal(readableOn("#0f766e"), "#ffffff");
    assert.equal(readableOn("#f0fdfa"), "#111111");
    assert.equal(brandPalette(["#0f766e", "#f0fdfa", "#f59e0b"]).accent, "#f59e0b");
  });
});
