/**
 * Image-generation stage with vision review: a rejected background is redrawn with a corrected
 * prompt, the best of `MAX_IMAGE_ATTEMPTS` is kept, and nothing is reviewed without a vision model.
 * Cloudflare and Gemini are stubbed through `fetch`; storage is a temp dir.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import { gradientPng } from "../src/lib/ai/image/providers/mock";
import { getRepository } from "../src/lib/data";
import { clampProse, copyReviewSchema, storyboardSchema, type AssetSelection, type ImageReview, type Storyboard } from "../src/lib/pipeline/schemas";
import { MAX_IMAGE_ATTEMPTS, retryPrompt, runImageGenerationStage } from "../src/lib/pipeline/stages/image-generation";
import { getStorage } from "../src/lib/storage";
import type { Workspace } from "../src/lib/types";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-image-review-"));
const ENV: Record<string, string> = {
  SITARE_FORCE_STATIC: "true",
  STORAGE_DRIVER: "local",
  STORAGE_LOCAL_DIR: path.join(tmp, "storage"),
  IMAGE_PROVIDER: "cloudflare",
  CLOUDFLARE_ACCOUNT_ID: "acct",
  CLOUDFLARE_API_TOKEN: "cf-token",
  AI_PROVIDER: "gemini",
  AI_MODEL: "gemini-3.5-flash",
  // Exact call counts below; budgets and model chains are tested in quota.test.ts.
  AI_RATE_LIMITS: "off",
  AI_FALLBACK_MODELS: "none",
  GEMINI_API_KEY: "gm-key",
};
const saved: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;
const realWarn = console.warn;

before(() => {
  for (const [k, v] of Object.entries(ENV)) {
    saved[k] = process.env[k];
    process.env[k] = v;
  }
  console.warn = () => undefined;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});
after(async () => {
  for (const k of Object.keys(ENV)) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  console.warn = realWarn;
  await rm(tmp, { recursive: true, force: true });
});

const png = Buffer.from(gradientPng(64, 48, [20, 90, 80], [240, 200, 120])).toString("base64");
const review = (r: Partial<ImageReview>) => JSON.stringify({ visibleText: false, distortions: false, fit: 4, problems: [], ...r });

/** Cloudflare answers with an image; Gemini answers with the next queued review (or an error). */
function stub(reviews: (string | number)[]) {
  const prompts: string[] = [];
  let reviewCalls = 0;
  globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
    if (String(url).includes("cloudflare")) {
      prompts.push(String((init.body as FormData).get("prompt")));
      return Response.json({ success: true, result: { image: png } });
    }
    const next = reviews[reviewCalls++];
    if (typeof next === "number") return new Response("unavailable", { status: next });
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: next }] } }], usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 40 } });
  }) as typeof fetch;
  return { prompts, reviewCalls: () => reviewCalls };
}

async function setup(): Promise<{ ws: Workspace; storyboard: Storyboard; selection: AssetSelection }> {
  const repo = await getRepository();
  const ws = await repo.createWorkspace(`usr_${Math.random()}`, { name: "SmileCare Dental", industry: "healthcare-dental", location: "Varanasi, Uttar Pradesh", description: "", handle: "@s", followers: 1, platforms: ["instagram"], timezone: "Asia/Kolkata" } as never);
  const storyboard = storyboardSchema.parse({
    format: "image_post",
    width: 1080,
    height: 1350,
    rationale: "",
    scenes: [
      {
        id: "scene-1",
        durationSec: null,
        template: "split",
        visual: { description: "A dentist talking to a patient in a bright clinic", preferredAssetTypes: [], imagePrompt: "A dentist talking to a patient.", backgroundPrompt: "A dentist talking to a patient in a bright clinic." },
        textPosition: "bottom",
        colorScheme: "brand",
        logoPlacement: "none",
        textZones: [{ role: "headline", text: "Why gums bleed" }],
      },
    ],
  });
  const selection: AssetSelection = { scenes: [{ sceneId: "scene-1", source: "generate", assetId: null, method: "rules", reason: "No photo fits.", candidates: [] }], logoAssetId: null };
  return { ws, storyboard, selection };
}

const run = async () => {
  const { ws, storyboard, selection } = await setup();
  return runImageGenerationStage({ workspace: ws, input: { topic: "Why gums bleed while brushing", platform: "instagram" }, generationId: "gen_1", storyboard, selection });
};

describe("image review in the image-generation stage", () => {
  it("redraws an image with lettering, with a corrected prompt, and keeps the passing one", async () => {
    const calls = stub([review({ visibleText: true, problems: ["garbled lettering on a wall poster"] }), review({ fit: 5 })]);
    const out = await run();
    const [scene] = out.scenes;
    assert.equal(scene.attempts, 2);
    assert.equal(scene.review?.passed, true);
    assert.equal(scene.review?.fit, 5);
    assert.equal(calls.prompts.length, 2);
    assert.ok(!calls.prompts[0].includes("Plain, unmarked"));
    assert.match(calls.prompts[1], /Plain, unmarked surfaces throughout\.$/);
    assert.ok(scene.costUsd > 0, "image and review costs are added up");
    assert.ok(await (await getStorage()).get(scene.storagePath!), "only the kept image is stored and readable");
  });

  it(`keeps the best of ${MAX_IMAGE_ATTEMPTS} when every image has problems`, async () => {
    stub([
      review({ visibleText: true, distortions: true, fit: 2 }),
      review({ visibleText: true, fit: 4 }),
      review({ distortions: true, fit: 3, problems: ["six fingers on the left hand"] }),
    ]);
    const [scene] = (await run()).scenes;
    assert.equal(scene.attempts, MAX_IMAGE_ATTEMPTS);
    assert.equal(scene.review?.passed, false);
    assert.deepEqual(scene.review?.problems, ["six fingers on the left hand"], "no lettering beats a better fit with lettering");
  });

  it("keeps the first image unreviewed when no model can look at it", async () => {
    const calls = stub([503, 503, 503, 503]);
    const [scene] = (await run()).scenes;
    assert.equal(scene.attempts, 1);
    assert.equal(scene.review, undefined);
    assert.equal(calls.prompts.length, 1, "an outage does not burn image quota");
  });

  it("adds positive fixes for what the review found", () => {
    const base = "A dentist in a clinic.";
    assert.equal(retryPrompt(base, { visibleText: false, distortions: false, fit: 2, problems: [] }), base);
    assert.match(retryPrompt(base, { visibleText: true, distortions: true, fit: 2, problems: [] }), /Plain, unmarked surfaces.*anatomically correct/);
  });
});

describe("lenient prose fields", () => {
  it("clamps long prose at a word boundary instead of rejecting it", () => {
    const long = "word ".repeat(100).trim();
    const out = clampProse(long, 50);
    assert.ok([...out].length <= 50);
    assert.ok(out.endsWith("word…"));
    assert.equal(clampProse("short", 50), "short");
    const parsed = copyReviewSchema.parse({
      scores: { relevance: 5, brand: 5, clarity: 5, safety: 5 },
      issues: Array.from({ length: 10 }, () => ({ severity: "minor", stage: "script", problem: "x".repeat(500) })),
    });
    assert.equal(parsed.issues.length, 8);
    assert.ok([...parsed.issues[0].problem].length <= 300);
  });
});
