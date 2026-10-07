import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import { resolveImageProviderConfig } from "../src/lib/ai/image/config";
import { generateImage } from "../src/lib/ai/image/generate";
import { fitSpaceSize, parseGradioEvents, spaceUrl } from "../src/lib/ai/image/providers/huggingface";
import { gradientPng } from "../src/lib/ai/image/providers/mock";
import { createLocalAccount, createSessionToken, localAuthEnabled, readSessionToken, verifyLocalAccount } from "../src/lib/auth/local";
import { StaticRepository } from "../src/lib/data/static-repository";

const realFetch = globalThis.fetch;
const realWarn = console.warn;
const ENV = ["IMAGE_PROVIDER", "IMAGE_MODEL", "HF_TOKEN", "HF_IMAGE_SPACE", "IMAGE_FALLBACK_TO_MOCK", "AI_FALLBACK_TO_MOCK", "LOCAL_AUTH", "LOCAL_AUTH_FILE", "LOCAL_AUTH_SECRET", "NEXT_PUBLIC_SUPABASE_URL"];
let saved: Record<string, string | undefined> = {};
let dir = "";

before(() => {
  saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
  dir = mkdtempSync(path.join(tmpdir(), "sitare-platform-"));
});
after(() => {
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  rmSync(dir, { recursive: true, force: true });
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
});

describe("Hugging Face Space image provider", () => {
  it("derives the Space URL and FLUX-friendly sizes", () => {
    assert.equal(spaceUrl("black-forest-labs/FLUX.1-schnell"), "https://black-forest-labs-flux-1-schnell.hf.space");
    assert.equal(spaceUrl("https://x.hf.space/"), "https://x.hf.space");
    assert.deepEqual(fitSpaceSize(1080, 1350), { width: 1024, height: 1280 });
  });

  it("parses Gradio completion and error streams", () => {
    assert.deepEqual(parseGradioEvents('event: generating\ndata: null\n\nevent: complete\ndata: [{"url":"https://f/img.webp"}, 42]\n\n'), [{ url: "https://f/img.webp" }, 42]);
    assert.throws(() => parseGradioEvents("event: error\ndata: null\n\n"), /ZeroGPU quota/);
    assert.throws(() => parseGradioEvents("event: heartbeat\ndata: null\n\n"), /without a result/);
  });

  it("is opt-in without a token and runs submit → stream → download", async () => {
    for (const k of ["IMAGE_PROVIDER", "HF_TOKEN", "HF_IMAGE_SPACE", "IMAGE_MODEL"]) delete process.env[k];
    assert.equal(resolveImageProviderConfig().provider, "mock");
    process.env.IMAGE_PROVIDER = "huggingface";
    const cfg = resolveImageProviderConfig();
    assert.equal(cfg.provider, "huggingface");
    assert.equal(cfg.model, "black-forest-labs/FLUX.1-schnell");

    const png = Buffer.from(gradientPng(32, 40, [0, 0, 0], [255, 255, 255]));
    const urls: string[] = [];
    globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
      const url = String(input);
      urls.push(`${init.method ?? "GET"} ${url}`);
      if (url.endsWith("/gradio_api/call/infer")) {
        const body = JSON.parse(String(init.body)) as { data: unknown[] };
        assert.equal(body.data[3], 1024);
        assert.equal(body.data[4], 1280);
        return Response.json({ event_id: "e1" });
      }
      if (url.endsWith("/gradio_api/call/infer/e1")) return new Response('event: complete\ndata: [{"url":"https://space/file=img.png"}, 7]\n\n');
      return new Response(png);
    }) as typeof fetch;

    const img = await generateImage({ task: "test", prompt: "a calm clinic", width: 1080, height: 1350 });
    assert.equal(img.provider, "huggingface");
    assert.equal(img.mock, false);
    assert.equal(img.mimeType, "image/png");
    assert.equal(img.width, 32);
    assert.deepEqual(urls.map((u) => u.split(" ")[0]), ["POST", "GET", "GET"]);
  });

  it("falls back to the mock with the quota reason when the Space refuses", async () => {
    process.env.IMAGE_PROVIDER = "huggingface";
    console.warn = () => {};
    globalThis.fetch = (async (input: string | URL) => (String(input).endsWith("/infer") ? Response.json({ event_id: "e2" }) : new Response("event: error\ndata: null\n\n"))) as typeof fetch;
    const img = await generateImage({ task: "test", prompt: "x", width: 400, height: 500 });
    assert.equal(img.mock, true);
    assert.match(img.fallbackReason ?? "", /ZeroGPU quota/);
  });
});

describe("local development auth", () => {
  it("is on only without Supabase outside production, unless forced", () => {
    delete process.env.LOCAL_AUTH;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.supabase.co";
    assert.equal(localAuthEnabled(), false);
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    assert.equal(localAuthEnabled(), true);
    process.env.LOCAL_AUTH = "false";
    assert.equal(localAuthEnabled(), false);
    delete process.env.LOCAL_AUTH;
  });

  it("hashes passwords, rejects duplicates and wrong passwords, and signs sessions", () => {
    process.env.LOCAL_AUTH_FILE = path.join(dir, "auth.json");
    const user = createLocalAccount("Owner@Clinic.test", "secret-123", "Dr. Owner");
    assert.equal(user.email, "owner@clinic.test");
    assert.throws(() => createLocalAccount("owner@clinic.test", "x12345", null), /already exists/);
    assert.equal(verifyLocalAccount("owner@clinic.test", "wrong-pass"), null);
    assert.equal(verifyLocalAccount("OWNER@clinic.test", "secret-123")?.id, user.id);

    const token = createSessionToken(user.id);
    assert.equal(readSessionToken(token)?.email, "owner@clinic.test");
    const [id, exp, sig] = token.split(".");
    assert.equal(readSessionToken(`${id}.${Number(exp) + 1}.${sig}`), null, "tampered expiry");
    assert.equal(readSessionToken(createSessionToken(user.id, Date.now() - 40 * 86_400_000)), null, "expired");
    assert.equal(readSessionToken("garbage"), null);
  });
});

describe("trend scan persistence (in-memory repository)", () => {
  it("creates, updates and returns the latest scan per workspace", async () => {
    const repo = new StaticRepository();
    const a = await repo.createTrendScan("ws_a", "Varanasi");
    assert.equal(a.status, "running");
    const b = await repo.createTrendScan("ws_a", "Varanasi");
    await repo.updateTrendScan("ws_a", b.id, { status: "ready", content: { matches: [] }, provider: "mock" });
    const latest = await repo.getLatestTrendScan("ws_a");
    assert.equal(latest?.id, b.id);
    assert.equal(latest?.status, "ready");
    assert.equal(await repo.getLatestTrendScan("ws_b"), null);
    assert.equal(await repo.updateTrendScan("ws_b", b.id, { status: "failed" }), null, "scoped to the workspace");
  });
});
