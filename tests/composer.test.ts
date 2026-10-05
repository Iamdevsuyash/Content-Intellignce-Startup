/**
 * Composer: brand palette contrast, text fitting and layout geometry for every template, plus one
 * real render per template (Satori + sharp, fallback font, no network).
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import sharp from "sharp";
import { readImageInfo } from "../src/lib/assets/image-info";
import { contrastRatio, parseHex, scenePalette, toHex } from "../src/lib/pipeline/compose/colors";
import { composeScene } from "../src/lib/pipeline/compose";
import { estimateLines, fitFontSize, planScene, TEXT_RULES } from "../src/lib/pipeline/compose/layout";
import { POST_TEMPLATE_IDS, type Scene } from "../src/lib/pipeline/schemas";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-composer-"));
process.env.FONT_CACHE_DIR = tmp;
const realFetch = globalThis.fetch;
const realWarn = console.warn;
after(async () => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  await rm(tmp, { recursive: true, force: true });
});

const CANVAS = { width: 1080, height: 1350 };
const FONTS = { heading: "Poppins" as const, body: "Inter" as const };

function scene(over: Partial<Scene> = {}): Scene {
  return {
    id: "scene-1",
    durationSec: null,
    template: "full-bleed",
    visual: { description: "A dentist", preferredAssetTypes: [], imagePrompt: "A dentist at work", backgroundPrompt: "A dentist at work." },
    textPosition: "bottom",
    colorScheme: "brand",
    logoPlacement: "top-left",
    textZones: [
      { role: "headline", text: "Why do gums bleed when you brush?" },
      { role: "supporting", text: "Gentle, painless care from Varanasi's most trusted family dentists." },
      { role: "cta", text: "Book your visit" },
    ],
    ...over,
  };
}

describe("Brand palette", () => {
  it("always picks readable text for any brand colour and scheme", () => {
    // A sweep of hues and lightnesses, including awkward mid-greys and pastels.
    for (let r = 0; r <= 255; r += 51)
      for (let g = 0; g <= 255; g += 51)
        for (let b = 0; b <= 255; b += 51) {
          const brand = toHex([r, g, b]);
          for (const scheme of ["brand", "dark", "light"] as const) {
            const p = scenePalette([brand], scheme);
            const text = contrastRatio(parseHex(p.text)!, parseHex(p.background)!);
            assert.ok(text >= 4.5, `${brand}/${scheme}: text ${text.toFixed(2)}`);
            assert.ok(contrastRatio(parseHex(p.accentText)!, parseHex(p.accent)!) >= 4.5, `${brand}/${scheme}: CTA`);
            if (scheme !== "light") assert.ok(contrastRatio([255, 255, 255], parseHex(p.scrim)!) >= 9, `${brand}/${scheme}: scrim`);
          }
        }
  });

  it("falls back to a default palette and ignores invalid colours", () => {
    const p = scenePalette(["not-a-colour"], "brand");
    assert.match(p.background, /^#[0-9a-f]{6}$/);
  });
});

describe("Text fitting", () => {
  it("wraps on word boundaries and shrinks to the line budget", () => {
    assert.equal(estimateLines("short", 100, 936), 1);
    assert.ok(estimateLines("a much longer headline that will need several lines", 100, 936) >= 3);
    const fit = fitFontSize("Why do my gums bleed every single time I brush my teeth?", 936, TEXT_RULES.split.headline, 0.6);
    assert.ok(fit.lines <= TEXT_RULES.split.headline.maxLines);
    assert.ok(fit.fontSize < TEXT_RULES.split.headline.max, "long headline is shrunk");
    assert.equal(fitFontSize("Hi", 936, TEXT_RULES.split.headline).fontSize, TEXT_RULES.split.headline.max);
  });
});

describe("Layout", () => {
  it("keeps text, image and logo inside the canvas without overlapping", () => {
    for (const template of POST_TEMPLATE_IDS)
      for (const textPosition of ["top", "center", "bottom"] as const)
        for (const logoPlacement of ["top-left", "top-right", "bottom-left", "bottom-right", "none"] as const) {
          const plan = planScene(scene({ template, textPosition, logoPlacement }), CANVAS, FONTS, true);
          const label = `${template}/${textPosition}/${logoPlacement}`;
          const inside = (r: { left: number; top: number; width: number; height: number }) =>
            r.left >= 0 && r.top >= 0 && r.left + r.width <= CANVAS.width && r.top + r.height <= CANVAS.height;
          assert.ok(inside(plan.textBlock), `${label}: text inside`);
          assert.ok(inside(plan.image), `${label}: image inside`);
          if (logoPlacement === "none") assert.equal(plan.logo, null);
          else {
            assert.ok(plan.logo && inside(plan.logo), `${label}: logo inside`);
            const t = plan.textBlock;
            const l = plan.logo!;
            const overlaps = l.left < t.left + t.width && t.left < l.left + l.width && l.top < t.top + t.height && t.top < l.top + l.height;
            // Centred full-bleed text sits mid-canvas; corners never reach it.
            assert.ok(!overlaps, `${label}: logo overlaps text`);
          }
        }
  });

  it("respects the template image slots asset selection relies on", () => {
    assert.deepEqual(planScene(scene({ template: "split" }), CANVAS, FONTS, false).image, { left: 0, top: 0, width: 1080, height: 810 });
    const framed = planScene(scene({ template: "framed" }), CANVAS, FONTS, false).image;
    assert.equal(framed.width, 880);
    assert.equal(framed.height, 700);
  });
});

describe("Rendering", () => {
  it("renders every template to a 1080×1350 JPEG with readable text", async () => {
    globalThis.fetch = (async () => new Response("offline", { status: 503 })) as unknown as typeof fetch;
    console.warn = () => undefined;
    const photo = new Uint8Array(await sharp({ create: { width: 1200, height: 1500, channels: 3, background: "#f4f4f4" } }).webp().toBuffer());
    const logo = new Uint8Array(await sharp({ create: { width: 300, height: 120, channels: 4, background: "#0f766e" } }).png().toBuffer());

    for (const template of POST_TEMPLATE_IDS) {
      const post = await composeScene({
        scene: scene({ template }),
        canvas: CANVAS,
        brand: { colors: ["#0f766e", "#f59e0b"], headingFont: "Poppins", bodyFont: "Inter" },
        image: photo, // WebP input is converted for Satori
        logo,
      });
      assert.deepEqual(readImageInfo(post.bytes), { mimeType: "image/jpeg", width: 1080, height: 1350 }, template);
      assert.ok(post.report.textContrast >= 4.5, `${template}: ${post.report.textContrast}`);
      assert.equal(post.report.logoPlaced, true);
      assert.deepEqual(post.report.fontsMissing, ["Poppins", "Inter"]);
      if (template === "full-bleed") assert.ok(post.report.scrimOpacity !== null && post.report.scrimOpacity > 0.3, "white photo needs a strong scrim");
    }
  });
});
