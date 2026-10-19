/**
 * Trend-aware image posts: layout steering, imagery cues, the header badge and one real render
 * with the strip (Satori + sharp, fallback font, no network).
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import sharp from "sharp";
import { accountSignals } from "../src/lib/analytics/aggregate";
import type { WorkspaceContext } from "../src/lib/ai/context";
import { getDemoDataset } from "../src/lib/demo/seed";
import { readImageInfo } from "../src/lib/assets/image-info";
import { composeScene } from "../src/lib/pipeline/compose";
import { storyboardDraftSchema, type PostScript } from "../src/lib/pipeline/schemas";
import { buildBackgroundPrompt, buildStoryboard, runStoryboardStage } from "../src/lib/pipeline/stages/storyboard";
import { steerTemplate, trendBadge, trendLayoutLines, trendStyle } from "../src/lib/pipeline/trend-style";
import { toTrendBrief } from "../src/lib/trends/brief";
import type { GenerationInput, TrendBrief } from "../src/lib/types";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-trend-style-"));
process.env.FONT_CACHE_DIR = tmp;
const realFetch = globalThis.fetch;
const realWarn = console.warn;
after(async () => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  await rm(tmp, { recursive: true, force: true });
});

const ds = getDemoDataset();
const ctx: WorkspaceContext = { ...ds, signals: accountSignals(ds.posts) };
const MOCK = { provider: "mock" as const };

const diwali: TrendBrief = { id: "t1", name: "Diwali shopping", angle: "Festive season footfall", hashtags: ["#Diwali"], solemn: false, kind: "seasonal" };
const solemn: TrendBrief = { id: "t2", name: "National mourning day", angle: "A day of remembrance", hashtags: [], solemn: true, kind: "topic" };
const script: PostScript = { headline: "Light up your smile", supportingLine: "Festive dental offers", cta: "Book now", caption: "c", hashtags: ["#Diwali"], altText: "alt" } as PostScript;

describe("trendStyle", () => {
  it("picks imagery for a known occasion and a kicker for the kind", () => {
    const s = trendStyle(diwali);
    assert.match(s.visualCue, /diyas/);
    assert.equal(s.kicker, "Festive season");
    assert.equal(s.templates[0], "poster");
  });

  it("falls back to a generic cue and a topic style without a kind", () => {
    const s = trendStyle({ id: "x", name: "Smart toothbrush", angle: "People ask about them", hashtags: [], solemn: false });
    assert.equal(s.kicker, "Trending now");
    assert.match(s.visualCue, /naturally reflects/);
  });

  it("keeps a solemn trend calm: respectful kicker, no loud layouts", () => {
    const s = trendStyle(solemn);
    assert.equal(s.kicker, "In remembrance");
    assert.ok(!s.templates.includes("poster") && !s.templates.includes("card"));
    assert.equal(steerTemplate("poster", solemn), "framed");
    assert.equal(steerTemplate("split", solemn), "split");
    assert.equal(steerTemplate("poster", diwali), "poster", "a normal trend keeps the model's choice");
    assert.equal(steerTemplate("poster", undefined), "poster");
  });
});

describe("trendBadge", () => {
  it("names the trend, without a leading hash and within one line", () => {
    assert.deepEqual(trendBadge({ ...diwali, name: "#Diwali" }), { kicker: "Festive season", name: "Diwali" });
    assert.ok(trendBadge({ ...diwali, name: "x".repeat(80) })!.name.length <= 42);
    assert.equal(trendBadge(undefined), null);
  });

  it("carries the trend type from the Trend row into the brief", () => {
    const brief = toTrendBrief({ id: "t", name: "Monsoon care", description: "Rain", relatedHashtags: [], type: "seasonal" }, new Set());
    assert.equal(brief.kind, "seasonal");
  });
});

describe("storyboard with a trend", () => {
  const draft = storyboardDraftSchema.parse({
    scenes: [{ template: "poster", visual: { description: "A smiling patient in a clinic", preferredAssetTypes: ["photo"], imagePrompt: "A smiling adult in a bright dental clinic." }, textRoles: ["headline", "cta"] }],
  });

  it("adds the badge and the occasion's imagery to the background prompt", () => {
    const sb = buildStoryboard(draft, script, ctx.workspace, diwali);
    assert.deepEqual(sb.scenes[0].trendBadge, { kicker: "Festive season", name: "Diwali shopping" });
    assert.match(sb.scenes[0].visual.backgroundPrompt, /diyas/);
    assert.match(sb.scenes[0].visual.backgroundPrompt, /No text, letters/);
    assert.equal(buildStoryboard(draft, script, ctx.workspace).scenes[0].trendBadge, undefined, "no trend, no badge");
  });

  it("corrects a loud layout on a solemn occasion", () => {
    const sb = buildStoryboard(draft, script, ctx.workspace, solemn);
    assert.equal(sb.scenes[0].template, "framed");
    assert.match(sb.scenes[0].visual.backgroundPrompt, /nothing festive/);
  });

  it("tells the LLM which layouts and imagery suit the trend, and the mock follows the trend", async () => {
    assert.ok(trendLayoutLines(diwali).join("\n").includes("poster, full-bleed, framed"));
    const input: GenerationInput = { topic: "festive offers", platform: "instagram", trend: diwali };
    const r = await runStoryboardStage({ workspace: ctx.workspace, input, script, assets: [] }, { overrides: MOCK });
    assert.equal(r.data.scenes[0].template, "poster");
    assert.equal(r.data.scenes[0].trendBadge?.name, "Diwali shopping");
    assert.match(buildBackgroundPrompt(r.data.scenes[0], ctx.workspace, diwali), /diyas/);
  });
});

describe("composer with the trend strip", () => {
  it("draws the strip on top, keeps the canvas size and reports it", async () => {
    globalThis.fetch = (async () => new Response("offline", { status: 503 })) as unknown as typeof fetch;
    console.warn = () => undefined;
    const sb = buildStoryboard(
      storyboardDraftSchema.parse({ scenes: [{ template: "split", visual: { description: "A clinic interior", preferredAssetTypes: [], imagePrompt: "A bright clinic interior." } }] }),
      script,
      ctx.workspace,
      diwali,
    );
    const photo = new Uint8Array(await sharp({ create: { width: 1200, height: 1500, channels: 3, background: "#ddd" } }).webp().toBuffer());
    const brand = { colors: ["#0f766e", "#f59e0b"], headingFont: "Poppins" as const, bodyFont: "Inter" as const };
    const post = await composeScene({ scene: sb.scenes[0], canvas: { width: sb.width, height: sb.height }, brand, image: photo, logo: null, trendBadge: sb.scenes[0].trendBadge });
    assert.deepEqual(readImageInfo(post.bytes), { mimeType: "image/jpeg", width: sb.width, height: sb.height });
    if (process.env.TREND_PREVIEW_DIR) await sharp(Buffer.from(post.bytes)).toFile(path.join(process.env.TREND_PREVIEW_DIR, "trend-split.jpg"));
    assert.equal(post.report.trendHeader, true);
    assert.ok(post.report.textContrast >= 4.5);

    // The top band is the accent colour, not the photo.
    const px = await sharp(Buffer.from(post.bytes)).extract({ left: 4, top: 4, width: 1, height: 1 }).raw().toBuffer();
    assert.ok(px[0] > 200 && px[1] > 130 && px[2] < 80, `accent band at the top, got ${[...px]}`);

    const plain = await composeScene({ scene: sb.scenes[0], canvas: { width: sb.width, height: sb.height }, brand, image: photo, logo: null });
    assert.equal(plain.report.trendHeader, false);
  });
});
