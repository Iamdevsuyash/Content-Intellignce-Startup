import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { readImageInfo } from "../src/lib/assets/image-info";
import { describeImageConfig, resolveImageProviderConfig } from "../src/lib/ai/image/config";
import { generateImage } from "../src/lib/ai/image/generate";
import { estimateCloudflareCost, fitCloudflareSize } from "../src/lib/ai/image/providers/cloudflare";
import { gradientPng } from "../src/lib/ai/image/providers/mock";

const ENV_KEYS = [
  "IMAGE_PROVIDER",
  "IMAGE_MODEL",
  "IMAGE_FALLBACK_TO_MOCK",
  "AI_FALLBACK_TO_MOCK",
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_AI_BASE_URL",
];
let saved: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;
const realWarn = console.warn;

interface Call {
  url: string;
  init: RequestInit;
}
let calls: Call[] = [];

function stubFetch(...responses: (() => Response)[]) {
  calls = [];
  let i = 0;
  globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    const next = responses[Math.min(i++, responses.length - 1)];
    return next();
  }) as typeof fetch;
}

const tinyPng = Buffer.from(gradientPng(16, 20, [0, 0, 0], [255, 255, 255])).toString("base64");
const ok = () => Response.json({ success: true, result: { image: tinyPng } });

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  console.warn = () => {};
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  globalThis.fetch = realFetch;
  console.warn = realWarn;
});

function useCloudflare() {
  process.env.CLOUDFLARE_ACCOUNT_ID = "acct-1";
  process.env.CLOUDFLARE_API_TOKEN = "cf-token";
}

const req = { prompt: "sunlit bakery counter, no text", width: 1080, height: 1350, task: "test" };

describe("image provider resolution", () => {
  it("uses the mock when nothing is configured", () => {
    assert.equal(resolveImageProviderConfig().provider, "mock");
    assert.equal(describeImageConfig().hasKey, false);
  });

  it("auto-detects Cloudflare from its credentials, with FLUX.2 klein 4B as default", () => {
    useCloudflare();
    const cfg = resolveImageProviderConfig();
    assert.equal(cfg.provider, "cloudflare");
    assert.equal(cfg.model, "@cf/black-forest-labs/flux-2-klein-4b");
    assert.equal(cfg.accountId, "acct-1");
    assert.equal(describeImageConfig().hasKey, true);
  });

  it("lets IMAGE_PROVIDER force the mock and IMAGE_MODEL pick a model", () => {
    useCloudflare();
    process.env.IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
    assert.equal(resolveImageProviderConfig().model, "@cf/black-forest-labs/flux-1-schnell");
    process.env.IMAGE_PROVIDER = "mock";
    assert.equal(resolveImageProviderConfig().provider, "mock");
  });
});

describe("cloudflare sizing and cost", () => {
  it("rounds to multiples of 16 and clamps to 256–1920 keeping aspect", () => {
    assert.deepEqual(fitCloudflareSize(1080, 1350), { width: 1088, height: 1344 });
    assert.deepEqual(fitCloudflareSize(4000, 2000), { width: 1920, height: 960 });
    assert.deepEqual(fitCloudflareSize(100, 200), { width: 256, height: 512 });
  });

  it("estimates list prices per model", () => {
    assert.ok(Math.abs(estimateCloudflareCost("@cf/black-forest-labs/flux-2-klein-4b", 1024, 1280)! - 6 * 0.000287) < 1e-9);
    assert.ok(estimateCloudflareCost("@cf/black-forest-labs/flux-1-schnell", 1024, 1024)! < 0.001);
    assert.equal(estimateCloudflareCost("@cf/unknown/model", 1024, 1024), undefined);
  });
});

describe("generateImage", () => {
  it("returns a valid PNG of the requested size from the mock, using the palette", async () => {
    const img = await generateImage({ ...req, palette: ["#112233", "#ffeedd"] });
    assert.equal(img.mock, true);
    assert.equal(img.costUsd, 0);
    assert.deepEqual(readImageInfo(img.bytes), { mimeType: "image/png", width: 1080, height: 1350 });
  });

  it("sends FLUX.2 klein requests as multipart with size, and reports the real image size", async () => {
    useCloudflare();
    stubFetch(ok);
    const img = await generateImage(req);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.cloudflare.com/client/v4/accounts/acct-1/ai/run/@cf/black-forest-labs/flux-2-klein-4b");
    assert.equal((calls[0].init.headers as Record<string, string>).authorization, "Bearer cf-token");
    const form = calls[0].init.body as FormData;
    assert.equal(form.get("width"), "1088");
    assert.equal(form.get("height"), "1344");
    assert.equal(img.provider, "cloudflare");
    assert.equal(img.mock, false);
    assert.equal(img.mimeType, "image/png");
    assert.deepEqual([img.width, img.height], [16, 20]);
  });

  it("sends FLUX.1 schnell requests as JSON", async () => {
    useCloudflare();
    process.env.IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
    stubFetch(ok);
    await generateImage(req);
    assert.deepEqual(JSON.parse(calls[0].init.body as string), { prompt: req.prompt, steps: 4 });
  });

  it("retries rate limits, then falls back to the mock with a reason", async () => {
    useCloudflare();
    stubFetch(() => new Response("slow down", { status: 429 }));
    const img = await generateImage(req, { attempts: 2 });
    assert.equal(calls.length, 2);
    assert.equal(img.mock, true);
    assert.match(img.fallbackReason ?? "", /Cloudflare 429/);
  });

  it("does not retry client errors and throws when fallback is disabled", async () => {
    useCloudflare();
    process.env.IMAGE_FALLBACK_TO_MOCK = "false";
    stubFetch(() => new Response("bad prompt", { status: 400 }));
    await assert.rejects(generateImage(req, { attempts: 3 }), /Cloudflare 400/);
    assert.equal(calls.length, 1);
  });
});
