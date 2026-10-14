/** Language contract for prompts, and the language / advertising-rule checks in quality check (warn only). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { footerChecks, languageComplianceChecks } from "../src/lib/pipeline/stages/quality-check";
import { DEFAULT_BRAND, DEFAULT_DETAILS, type Workspace } from "../src/lib/types";
import { contentLanguageOf, devanagariShare, languageInstruction, languageName } from "../src/lib/workspace/language";

function workspace(language: string, ruleset: "none" | "nmc-india" = "none"): Workspace {
  return {
    id: "ws",
    name: "Dr Rao's Skin Clinic",
    industry: "healthcare-skin",
    location: "Lucknow",
    description: "",
    handle: "@raoskin",
    followers: 0,
    platforms: ["instagram"],
    timezone: "Asia/Kolkata",
    brand: { ...DEFAULT_BRAND, language },
    details: { ...DEFAULT_DETAILS, compliance: { ruleset, aiMark: false, doctorFooter: false } },
  };
}

describe("Language helpers", () => {
  it("maps stored names to codes and back", () => {
    assert.equal(contentLanguageOf("English"), "en");
    assert.equal(contentLanguageOf(" hindi "), "hi");
    assert.equal(contentLanguageOf("हिन्दी"), "hi");
    assert.equal(contentLanguageOf("Tamil"), null);
    assert.equal(languageName("hi"), "Hindi");
    assert.equal(languageName("en"), "English");
  });

  it("keeps the old wording for English and other languages, and gives Hindi a script contract", () => {
    assert.equal(languageInstruction("English"), "LANGUAGE: English (all fields, including hashtags where natural).");
    assert.equal(languageInstruction("Tamil"), "LANGUAGE: Tamil (all fields, including hashtags where natural).");
    const hi = languageInstruction("Hindi");
    assert.match(hi, /Devanagari/);
    assert.match(hi, /आप/);
    assert.match(hi, /Sanskritised/);
  });

  it("measures the Devanagari share of letters", () => {
    assert.equal(devanagariShare("Hello"), 0);
    assert.equal(devanagariShare("नमस्ते"), 1);
    assert.equal(devanagariShare("123 !!"), 0);
    const mixed = devanagariShare("Dr. Rao से मिलें");
    assert.ok(mixed > 0.4 && mixed < 0.8, String(mixed));
  });
});

describe("Language and compliance checks", () => {
  it("passes Hindi copy written in Devanagari, and warns when it is in Roman script", () => {
    const ok = languageComplianceChecks(workspace("Hindi"), ["बारिश में बालों की देखभाल", "सही शैम्पू चुनें", "सेव करें"]);
    assert.equal(ok.find((c) => c.id === "script_mix")?.status, "pass");
    const roman = languageComplianceChecks(workspace("Hindi"), ["Baarish mein baalon ki dekhbhal", "Sahi shampoo chunein", "Save karein"]);
    assert.equal(roman.find((c) => c.id === "script_mix")?.status, "warn");
    assert.equal(roman.find((c) => c.id === "script_mix")?.stage, "script");
  });

  it("warns when English copy contains Hindi, and ignores unknown languages", () => {
    assert.equal(languageComplianceChecks(workspace("English"), ["बारिश में बालों की देखभाल"]).find((c) => c.id === "script_mix")?.status, "warn");
    assert.equal(languageComplianceChecks(workspace("English"), ["Hair care in the rains"]).length, 0);
    assert.equal(languageComplianceChecks(workspace("Tamil"), ["anything"]).length, 0);
  });

  it("applies advertising rules only when the workspace has a ruleset, and only ever warns", () => {
    const copy = ["Best skin clinic", "Free consultation this week", "Book now"];
    assert.equal(languageComplianceChecks(workspace("English", "none"), copy).length, 0);
    const checks = languageComplianceChecks(workspace("English", "nmc-india"), copy);
    const ids = checks.map((c) => c.id).sort();
    assert.deepEqual(ids, ["compliance_inducement", "compliance_solicitation", "compliance_superlative"]);
    assert.ok(checks.every((c) => c.status === "warn" && c.source === "rules"));
    assert.match(checks.find((c) => c.id === "compliance_inducement")!.detail, /8\.1\(x\)/);
  });

  it("says so when a ruleset applies and nothing is flagged", () => {
    const checks = languageComplianceChecks(workspace("English", "nmc-india"), ["Why sunscreen matters even on cloudy days", "Save this for later"]);
    assert.deepEqual(checks.map((c) => [c.id, c.status]), [["compliance", "pass"]]);
  });
});

describe("Facts strip checks", () => {
  const nmc = (compliance: Partial<Workspace["details"]["compliance"]>): Workspace => {
    const ws = workspace("English", "nmc-india");
    return { ...ws, details: { ...ws.details, compliance: { ...ws.details.compliance, aiMark: true, doctorFooter: true, ...compliance } } };
  };
  const carried = { doctor: true, contact: true, aiMark: true, registration: true, heightPx: 160 };

  it("passes when the strip carries the doctor and the AI mark", () => {
    assert.deepEqual(footerChecks(nmc({}), carried).map((c) => [c.id, c.status]), [["footer_doctor", "pass"], ["footer_ai_mark", "pass"]]);
  });

  it("warns, never fails, when a required element is missing or switched off", () => {
    const noDoctor = footerChecks(nmc({}), { ...carried, doctor: false });
    assert.equal(noDoctor.find((c) => c.id === "footer_doctor")?.status, "warn");
    assert.match(noDoctor.find((c) => c.id === "footer_doctor")!.detail, /Settings/);
    const off = footerChecks(nmc({ doctorFooter: false, aiMark: false }), { doctor: false, contact: false, aiMark: false, registration: false, heightPx: 0 });
    assert.deepEqual(off.map((c) => c.status), ["warn", "warn"]);
    assert.ok(footerChecks(nmc({}), carried).every((c) => c.status !== "fail"));
    const noReg = footerChecks(nmc({}), { ...carried, registration: false });
    assert.equal(noReg.find((c) => c.id === "footer_doctor")?.status, "warn");
    assert.match(noReg.find((c) => c.id === "footer_doctor")!.detail, /registration number/);
  });

  it("has nothing to say without a ruleset", () => {
    assert.deepEqual(footerChecks(workspace("English", "none"), { doctor: false, contact: false, aiMark: false, registration: false, heightPx: 0 }), []);
  });
});
