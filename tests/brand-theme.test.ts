/** Brand theme: colour maths, readable tokens for any brand colour, safe CSS, and the business identity. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { brandThemeCss, brandTokens, fitPrimary, readableOn } from "../src/lib/theme/brand-theme";
import { contrast, hexToOklch, isHexColor, oklchToHex, parseHex } from "../src/lib/theme/color";
import { dayPart, initialsOf, profileGaps, themeColors, withTitle, workspaceIdentity } from "../src/lib/theme/identity";
import { BRAND_PALETTES } from "../src/lib/onboarding/palettes";
import { DEFAULT_BRAND, DEFAULT_DETAILS, type Workspace } from "../src/lib/types";
import { getVertical } from "../src/lib/verticals";

function workspace(patch: Partial<Omit<Workspace, "brand" | "details">> & { brand?: Partial<Workspace["brand"]>; details?: Partial<Workspace["details"]> } = {}): Workspace {
  const { brand, details, ...rest } = patch;
  return {
    id: "ws",
    name: "Dr. Rao's Skin Clinic",
    industry: "healthcare-skin",
    location: "Kothrud, Pune",
    description: "",
    handle: "",
    followers: 0,
    platforms: ["instagram"],
    timezone: "Asia/Kolkata",
    ...rest,
    brand: { ...DEFAULT_BRAND, ...brand },
    details: { ...DEFAULT_DETAILS, ...details },
  };
}

describe("Colour maths", () => {
  it("accepts only hex colours", () => {
    for (const ok of ["#0f766e", "0F766E", "#abc", " #123456 "]) assert.equal(isHexColor(ok), true, ok);
    for (const bad of ["", "red", "#12345", "#gggggg", "url(x)", "#fff;}body{display:none", null, 7]) assert.equal(isHexColor(bad), false, String(bad));
    assert.deepEqual(parseHex("#0f766e"), [15, 118, 110]);
    assert.deepEqual(parseHex("#fff"), [255, 255, 255]);
  });

  it("round-trips through OKLCH", () => {
    for (const hex of ["#0f766e", "#9f1239", "#f59e0b", "#6d28d9", "#334155", "#ffffff", "#000000"]) {
      assert.equal(oklchToHex(hexToOklch(hex)!), hex);
    }
  });

  it("measures contrast like WCAG", () => {
    const black = hexToOklch("#000000")!;
    const white = hexToOklch("#ffffff")!;
    assert.ok(Math.abs(contrast(black, white) - 21) < 0.1);
    assert.ok(Math.abs(contrast(white, white) - 1) < 0.01);
  });
});

describe("Brand tokens", () => {
  const hues = Array.from({ length: 36 }, (_, i) => i * 10);
  const swatches = [
    ...BRAND_PALETTES.map((p) => p.colors[0]),
    "#ffff00", // pale yellow
    "#fde68a",
    "#0a0a0a", // near black
    "#ffffff",
    "#808080",
    ...hues.map((h) => oklchToHex({ l: 0.62, c: 0.2, h })),
  ];

  it("keeps text readable for any brand colour, in both modes", () => {
    for (const hex of swatches) {
      const base = hexToOklch(hex)!;
      for (const mode of ["light", "dark"] as const) {
        const primary = fitPrimary(base, mode);
        const onPrimary = readableOn(primary);
        assert.ok(contrast(primary, onPrimary) >= 4.5, `${hex} ${mode}: label on primary`);
        const page = mode === "light" ? { l: 0.985, c: 0, h: 0 } : { l: 0.16, c: 0, h: 0 };
        assert.ok(contrast(primary, page) >= 4.5, `${hex} ${mode}: primary as text on the page`);
      }
    }
  });

  it("themes with the business colour's hue", () => {
    const tokens = brandTokens(["#9f1239"], "light");
    const hue = (value: string) => Number(/oklch\([\d.]+ [\d.]+ ([\d.]+)\)/.exec(value)![1]);
    const base = hexToOklch("#9f1239")!.h;
    assert.ok(Math.abs(hue(tokens.primary) - base) < 1);
    assert.ok(Math.abs(hue(tokens.background) - base) < 1);
  });

  it("does not tint the page for a grey or black brand", () => {
    const tokens = brandTokens(["#808080"], "light");
    assert.match(tokens.background, /oklch\(0\.985 0\.00[0-4] /);
  });

  it("uses the third colour as a chart accent", () => {
    const withAccent = brandTokens(["#0f766e", "#f0fdfa", "#f59e0b"], "light");
    assert.ok(withAccent["chart-2"]);
    assert.equal(brandTokens(["#0f766e"], "light")["chart-2"], undefined);
  });

  it("gives dark mode every token light mode sets, so none leaks across", () => {
    const light = Object.keys(brandTokens(["#0f766e"], "light"));
    const dark = new Set(Object.keys(brandTokens(["#0f766e"], "dark")));
    for (const key of light) assert.ok(dark.has(key), `dark mode lacks --${key}`);
  });

  it("produces no stylesheet without a usable colour", () => {
    assert.equal(brandThemeCss([]), "");
    assert.equal(brandThemeCss(["not a colour", "red"]), "");
  });

  it("only ever writes numbers into the stylesheet, whatever is stored", () => {
    const css = brandThemeCss(["#0f766e", "#fff", "}</style><script>alert(1)</script>"]);
    assert.ok(css.startsWith(":root:root{"));
    assert.ok(css.includes(":root.dark{"));
    assert.doesNotMatch(css, /[<>]|script|alert/);
    assert.match(css, /^[\w:.{};\-()\s%/]+$/);
  });
});

describe("Business identity", () => {
  it("makes initials from the business name, skipping titles", () => {
    assert.equal(initialsOf("Dr. Rao's Skin Clinic"), "RS");
    assert.equal(initialsOf("SmileCare Dental Clinic"), "SD");
    assert.equal(initialsOf("The Healing Touch"), "HT");
    assert.equal(initialsOf("Sharma"), "S");
    assert.equal(initialsOf("  "), "");
  });

  it("keeps Devanagari letters whole", () => {
    assert.equal(initialsOf("डॉ. शर्मा क्लिनिक"), "शक");
    assert.equal(initialsOf("स्किन केयर"), "सके");
    // A letter keeps its own vowel sign, but not the letters a virama joins onto it (क्षमा is क, not क्ष).
    assert.equal(initialsOf("किरण क्लिनिक"), "कि" + "क");
    assert.equal(initialsOf("क्षमा क्लिनिक"), "कक");
  });

  it("addresses a doctor with the right title and never doubles it", () => {
    assert.equal(withTitle("Meera Rao", "en"), "Dr. Meera Rao");
    assert.equal(withTitle("Dr. Meera Rao", "en"), "Dr. Meera Rao");
    assert.equal(withTitle("मीरा राव", "hi"), "डॉ. मीरा राव");
    assert.equal(withTitle("डॉ. मीरा राव", "hi"), "डॉ. मीरा राव");
  });

  it("describes a clinic in its owner's language and vocabulary", () => {
    const ws = workspace({ details: { ...DEFAULT_DETAILS, team: [{ id: "d1", name: "Meera Rao", role: "", qualification: "MD", registrationNo: "1", showOnPosts: true }] } });
    const en = workspaceIdentity(ws, "en");
    assert.equal(en.kind, "Skin & Hair clinic");
    assert.equal(en.owner, "Dr. Meera Rao");
    assert.equal(en.nav.assets, "Clinic photos");
    assert.equal(en.nav.settings, "Clinic profile");
    const hi = workspaceIdentity(ws, "hi");
    assert.equal(hi.kind, "स्किन और हेयर क्लिनिक");
    assert.equal(hi.owner, "डॉ. Meera Rao");
    assert.equal(hi.nav.settings, "क्लिनिक प्रोफ़ाइल");
  });

  it("does not call the owner of a non-clinic 'Dr.'", () => {
    const ws = workspace({ industry: "restaurant", details: { ...DEFAULT_DETAILS, team: [{ id: "d1", name: "Asha Verma", role: "", qualification: "", registrationNo: "", showOnPosts: true }] } });
    const id = workspaceIdentity(ws, "en");
    assert.equal(id.owner, "Asha Verma");
    assert.equal(id.nav.settings, "Business profile");
  });

  it("has an owner of null when no one is named", () => {
    assert.equal(workspaceIdentity(workspace(), "en").owner, null);
  });

  it("themes with the business colours, else the kind of business's default, else nothing", () => {
    assert.deepEqual(themeColors(workspace({ brand: { colors: ["#9f1239", "#fff1f2"] } })), ["#9f1239", "#fff1f2"]);
    assert.deepEqual(themeColors(workspace({ brand: { colors: ["oops"] } })), [getVertical("healthcare-skin").defaultColor]);
    assert.deepEqual(themeColors(workspace({ industry: "restaurant" })), []);
  });

  it("greets by the time where the business is, not where the server is", () => {
    const at = new Date("2026-10-12T03:30:00Z"); // 09:00 in India, 23:00 the day before in Los Angeles
    assert.equal(dayPart(at, "Asia/Kolkata"), "morning");
    assert.equal(dayPart(at, "America/Los_Angeles"), "evening");
    assert.equal(dayPart(new Date("2026-10-12T08:30:00Z"), "Asia/Kolkata"), "afternoon");
    assert.equal(dayPart(new Date("2026-10-12T05:00:00Z"), "Not/AZone"), "morning");
  });

  it("lists what is missing from the profile, most useful first", () => {
    assert.deepEqual(profileGaps(workspace()), ["logo", "colors", "contact", "hours", "doctors"]);
    assert.deepEqual(profileGaps(workspace({ industry: "restaurant" })), ["logo", "colors", "contact", "hours"]);
    const done = workspace({
      brand: { logoAssetId: "a", colors: ["#0f766e"] },
      details: { ...DEFAULT_DETAILS, contact: { ...DEFAULT_DETAILS.contact, phone: "9876543210" }, hours: [{ days: ["mon"], open: "10:00", close: "18:00" }], team: [{ id: "d", name: "A", role: "", qualification: "", registrationNo: "", showOnPosts: true }] },
    });
    assert.deepEqual(profileGaps(done), []);
  });
});
