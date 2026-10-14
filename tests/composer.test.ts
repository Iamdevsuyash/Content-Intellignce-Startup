/**
 * Composer: brand palette contrast, text fitting and layout geometry for every template, plus one
 * real render per template (Satori + sharp, fallback font, no network).
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { readImageInfo } from "../src/lib/assets/image-info";
import { contrastRatio, parseHex, scenePalette, toHex } from "../src/lib/pipeline/compose/colors";
import { composeScene } from "../src/lib/pipeline/compose";
import { complexScriptFamily } from "../src/lib/pipeline/compose/fonts";
import { buildFooter } from "../src/lib/pipeline/compose/footer";
import { estimateLines, fitFontSize, planScene, TEXT_RULES, type TextMeter } from "../src/lib/pipeline/compose/layout";
import { ShapedMeter } from "../src/lib/pipeline/compose/shaped-text";
import { POST_TEMPLATE_IDS, type Scene } from "../src/lib/pipeline/schemas";
import { DEFAULT_BRAND, DEFAULT_DETAILS } from "../src/lib/types";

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

describe("Indic scripts (Satori cannot shape them, sharp/Pango can)", () => {
  const HINDI = [
    { role: "headline" as const, text: "क्षमा, त्रुटि: ज्ञान से स्वस्थ त्वचा" },
    { role: "supporting" as const, text: "धूप में निकलने से पहले सनस्क्रीन लगाना न भूलें। प्रत्येक दो घंटे में दोबारा लगाएँ।" },
    { role: "cta" as const, text: "अपॉइंटमेंट बुक करें" },
  ];
  const brand = { colors: ["#0f766e"], headingFont: "Poppins" as const, bodyFont: "Inter" as const };

  before(async () => {
    // The Devanagari fonts come from the font cache, as they do after the first real fetch.
    const dir = path.dirname(fileURLToPath(import.meta.url));
    for (const w of [400, 700]) await copyFile(path.join(dir, "fixtures/fonts", `NotoSansDevanagari-${w}.subset.ttf`), path.join(tmp, `Noto-Sans-Devanagari-${w}.ttf`));
    globalThis.fetch = (async () => new Response("offline", { status: 503 })) as unknown as typeof fetch;
    console.warn = () => undefined;
  });

  it("detects the script that needs a shaping engine", async () => {
    assert.equal(complexScriptFamily("मानसून में स्किन की देखभाल"), "Noto Sans Devanagari");
    assert.equal(complexScriptFamily("Dr. Sharma के साथ 10–7"), "Noto Sans Devanagari");
    assert.equal(complexScriptFamily("Why do gums bleed?"), null);
    assert.equal(await ShapedMeter.create(["Why do gums bleed?"]), null);
  });

  it("measures wrapped lines with the shaping engine, not an estimate", async () => {
    const shaper = await ShapedMeter.create([HINDI[1].text]);
    assert.ok(shaper);
    const zone = HINDI[1];
    const ask = (size: number, width: number) => shaper.meter(zone, size, width, 1.3)!;
    ask(34, 936); // first ask is an estimate and queues a measurement
    assert.equal(shaper.hasPending, true);
    ask(34, 300);
    await shaper.fill();
    assert.equal(shaper.hasPending, false);
    const wide = ask(34, 936);
    const narrow = ask(34, 300);
    assert.equal(shaper.hasPending, false, "answers now come from the cache");
    assert.ok(narrow.lines > wide.lines, `narrow ${narrow.lines} vs wide ${wide.lines}`);
    assert.ok(narrow.height > wide.height);
    assert.equal(shaper.meter({ role: "headline", text: "Latin only" }, 40, 900, 1.06), null, "Latin zones stay with Satori");
  });

  it("lets planScene use the measurements and flags shaped zones", () => {
    const meter: TextMeter = (zone) => (/[ऀ-ॿ]/.test(zone.text) ? { lines: 2, height: 200 } : null);
    const plan = planScene(scene({ template: "split", textZones: [...HINDI.slice(0, 2), { role: "cta", text: "Book" }] }), CANVAS, FONTS, false, meter);
    assert.deepEqual(plan.text.map((t) => Boolean(t.shaped)), [true, true, false]);
    assert.equal(plan.text[0].height, 200);
    assert.equal(plan.text[0].lines, 2);
    // Without a meter nothing is shaped: existing behaviour.
    assert.ok(planScene(scene({ template: "split", textZones: HINDI }), CANVAS, FONTS, false).text.every((t) => !t.shaped));
  });

  it("renders Hindi on every template, with every zone shaped, and keeps the logo and contrast checks", async () => {
    const logo = new Uint8Array(await sharp({ create: { width: 300, height: 120, channels: 4, background: "#0f766e" } }).png().toBuffer());
    const photo = new Uint8Array(await sharp({ create: { width: 1200, height: 1500, channels: 3, background: "#f4f4f4" } }).jpeg().toBuffer());
    for (const template of POST_TEMPLATE_IDS) {
      const post = await composeScene({ scene: scene({ template, textZones: HINDI }), canvas: CANVAS, brand, image: photo, logo });
      assert.deepEqual(readImageInfo(post.bytes), { mimeType: "image/jpeg", width: 1080, height: 1350 }, template);
      assert.deepEqual([...post.report.shapedRoles].sort(), ["cta", "headline", "supporting"], template);
      assert.ok(!post.report.fontsMissing.includes("Noto Sans Devanagari"), template);
      assert.ok(post.report.textContrast >= 4.5, `${template}: ${post.report.textContrast}`);
      assert.equal(post.report.logoPlaced, true, template);
    }
  });

  it("draws shaped text in the text colour on a transparent video overlay", async () => {
    const overlay = await composeScene({ scene: scene({ template: "reel", textPosition: "center", logoPlacement: "none", colorScheme: "dark", textZones: HINDI }), canvas: { width: 1080, height: 1920 }, brand, image: null, logo: null, mode: "overlay" });
    assert.equal(overlay.mimeType, "image/png");
    const { data, info } = await sharp(overlay.bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let ink = 0;
    let clear = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 200) ink++;
      else if (data[i] === 0) clear++;
    }
    assert.equal(info.width, 1080);
    assert.ok(ink > 2_000, "text pixels are drawn");
    assert.ok(clear > info.width * info.height * 0.5, "the rest stays transparent");
  });

  it("mixes Hindi and English in one zone", async () => {
    const post = await composeScene({
      scene: scene({ template: "split", logoPlacement: "none", textZones: [{ role: "headline", text: "Dr. Sharma के साथ स्किन चेकअप" }, { role: "cta", text: "WhatsApp करें" }] }),
      canvas: CANVAS,
      brand,
      image: null,
      logo: null,
    });
    assert.deepEqual([...post.report.shapedRoles].sort(), ["cta", "headline"]);
  });

  it("keeps Latin posts on the Satori path", async () => {
    const post = await composeScene({ scene: scene({ template: "split", logoPlacement: "none" }), canvas: CANVAS, brand, image: null, logo: null });
    assert.deepEqual(post.report.shapedRoles, []);
  });

  it("falls back to Satori when the script's font cannot be loaded", async () => {
    // No Bengali font in the cache and the network is down: the zone is drawn by Satori, as before.
    const post = await composeScene({
      scene: scene({ template: "split", logoPlacement: "none", textZones: [{ role: "headline", text: "আপনাকে স্বাগতম" }, { role: "cta", text: "যোগাযোগ করুন" }] }),
      canvas: CANVAS,
      brand,
      image: null,
      logo: null,
    });
    assert.deepEqual(post.report.shapedRoles, []);
    assert.ok(post.report.fontsMissing.includes("Noto Sans Bengali"));
    assert.deepEqual(readImageInfo(post.bytes), { mimeType: "image/jpeg", width: 1080, height: 1350 });
  });
});

describe("Facts strip under the post", () => {
  const brand = { colors: ["#0f766e", "#f59e0b"], headingFont: "Poppins" as const, bodyFont: "Inter" as const };
  const doctor = { id: "t1", name: "Dr. Anita Rao", role: "Dermatologist", qualification: "MD (Dermatology), MBBS", registrationNo: "UPMC 123456", showOnPosts: true };
  const details = {
    ...DEFAULT_DETAILS,
    contact: { ...DEFAULT_DETAILS.contact, phone: "9876543210", whatsapp: "9876511111" },
    address: { ...DEFAULT_DETAILS.address, locality: "Gomti Nagar", city: "Lucknow" },
    team: [doctor],
    compliance: { ruleset: "nmc-india" as const, aiMark: true, doctorFooter: true },
  };

  it("builds the lines from structured data, in the owner's language", () => {
    const en = buildFooter({ details, brand: { ...DEFAULT_BRAND, language: "English" } })!;
    assert.equal(en.lines[0].text, "Dr. Anita Rao · MD (Dermatology), MBBS · Reg. No. UPMC 123456");
    assert.equal(en.lines[1].text, "Ph 98765 43210 · WhatsApp 98765 11111 · Gomti Nagar, Lucknow");
    assert.equal(en.mark, "AI-generated");
    assert.deepEqual(en.has, { doctor: true, contact: true, aiMark: true, registration: true });
    const hi = buildFooter({ details, brand: { ...DEFAULT_BRAND, language: "Hindi" } })!;
    assert.match(hi.lines[0].text, /पंजीकरण सं\. UPMC 123456/);
    assert.match(hi.lines[1].text, /^फ़ोन 98765 43210/);
    assert.equal(hi.mark, "AI द्वारा बनाया गया");
  });

  it("shows only what is switched on and filled in", () => {
    assert.equal(buildFooter({ details: DEFAULT_DETAILS, brand: DEFAULT_BRAND }), null, "a workspace with no details has no strip");
    const contactOnly = buildFooter({ details: { ...DEFAULT_DETAILS, contact: { ...DEFAULT_DETAILS.contact, phone: "+91 98765 43210" } }, brand: DEFAULT_BRAND })!;
    assert.deepEqual(contactOnly.has, { doctor: false, contact: true, aiMark: false, registration: false });
    assert.equal(contactOnly.lines[0].text, "Ph 98765 43210");
    const hidden = buildFooter({ details: { ...details, team: [{ ...doctor, showOnPosts: false }] }, brand: DEFAULT_BRAND })!;
    assert.equal(hidden.has.doctor, false);
    const noReg = buildFooter({ details: { ...details, team: [{ ...doctor, registrationNo: " " }] }, brand: DEFAULT_BRAND })!;
    assert.deepEqual([noReg.has.doctor, noReg.has.registration], [true, false], "a doctor without a registration number is not 'complete'");
    assert.doesNotMatch(noReg.lines[0].text, /Reg\./);
    const sameNumber = buildFooter({ details: { ...details, contact: { ...details.contact, whatsapp: "98765 43210" } }, brand: DEFAULT_BRAND })!;
    assert.ok(!/WhatsApp/.test(sameNumber.lines.at(-1)!.text), "no duplicate WhatsApp number");
    assert.equal(buildFooter({ details: { ...details, team: [doctor, { ...doctor, id: "t2" }, { ...doctor, id: "t3" }] }, brand: DEFAULT_BRAND })!.lines.filter((l) => l.weight === 700).length, 2, "at most two practitioners");
  });

  it("keeps the 1080×1350 post size and reports what the strip carries", async () => {
    globalThis.fetch = (async () => new Response("offline", { status: 503 })) as unknown as typeof fetch;
    console.warn = () => undefined;
    const footer = buildFooter({ details, brand: { ...DEFAULT_BRAND, language: "English" } });
    for (const template of POST_TEMPLATE_IDS) {
      const plain = await composeScene({ scene: scene({ template }), canvas: CANVAS, brand, image: null, logo: null });
      const post = await composeScene({ scene: scene({ template }), canvas: CANVAS, brand, image: null, logo: null, footer });
      assert.deepEqual(readImageInfo(post.bytes), { mimeType: "image/jpeg", width: 1080, height: 1350 }, template);
      assert.deepEqual(plain.report.footer, { doctor: false, contact: false, aiMark: false, registration: false, heightPx: 0 }, template);
      assert.ok(post.report.footer.doctor && post.report.footer.contact && post.report.footer.aiMark, template);
      assert.ok(post.report.footer.heightPx > 80 && post.report.footer.heightPx < 260, `${template}: ${post.report.footer.heightPx}`);
      assert.ok(post.report.textContrast >= 4.5, template);
    }
  });

  it("draws the strip pixels at the bottom of the post, and leaves the top alone", async () => {
    const footer = buildFooter({ details, brand: DEFAULT_BRAND });
    const args = { scene: scene({ template: "split", logoPlacement: "none" }), canvas: CANVAS, brand, image: null, logo: null } as const;
    const [withStrip, without] = await Promise.all([composeScene({ ...args, footer }), composeScene(args)]);
    const rows = async (bytes: Uint8Array) => sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const a = await rows(withStrip.bytes);
    const b = await rows(without.bytes);
    const stripTop = CANVAS.height - withStrip.report.footer.heightPx;
    const bottom = (img: typeof a, y: number) => img.data.subarray(y * img.info.width * 3, (y + 1) * img.info.width * 3);
    assert.notDeepEqual(bottom(a, CANVAS.height - 40), bottom(b, CANVAS.height - 40), "the bottom rows differ");
    assert.equal(bottom(a, 2).equals(bottom(b, 2)), true, "the top of the design is unchanged by the strip");
    assert.ok(stripTop > 1000);
  });
});
