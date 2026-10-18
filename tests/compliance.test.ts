/** Compliance check: flags the claim-shaped wording of the NMC 2026 notice in English and Hindi, and stays quiet on ordinary copy. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ideaRules } from "../src/lib/ai/services/discover-trends";
import { checkCompliance, complianceAfterIndustryChange, compliancePromptLines, complianceDefaults, rulesFor } from "../src/lib/compliance";

const ids = (texts: string[]) => checkCompliance(texts, "nmc-india").map((f) => f.ruleId).sort();

describe("Compliance check (nmc-india)", () => {
  it("does nothing when no ruleset applies", () => {
    assert.deepEqual(checkCompliance(["Best clinic, guaranteed cure, 50% off"], "none"), []);
    assert.deepEqual(rulesFor("none"), []);
    assert.deepEqual(compliancePromptLines("none"), []);
  });

  it("flags each risky kind of English claim, with the clause", () => {
    assert.deepEqual(ids(["Visit the best dermatologist in Lucknow"]), ["superlative"]);
    assert.deepEqual(ids(["Guaranteed results in 2 weeks"]), ["guarantee"]);
    assert.deepEqual(ids(["Painless laser treatment"]), ["guarantee"]);
    assert.deepEqual(ids(["Free consultation this week"]), ["inducement"]);
    assert.deepEqual(ids(["Flat 30% off on peels"]), ["inducement"]);
    assert.deepEqual(ids(["What our happy patients say"]), ["testimonial"]);
    assert.deepEqual(ids(["Real before and after photos"]), ["before_after"]);
    assert.deepEqual(ids(["Book now before slots fill"]), ["solicitation"]);
    assert.deepEqual(ids(["10,000+ patients treated"]), ["patient_count"]);
    const [finding] = checkCompliance(["Free consultation"], "nmc-india");
    assert.match(finding.clause, /8\.1\(x\)/);
    assert.equal(finding.matched.toLowerCase(), "free consultation");
    assert.ok(finding.advice.en && finding.advice.hi);
  });

  it("flags the same claims written in Hindi", () => {
    assert.deepEqual(ids(["शहर का सबसे अच्छा डॉक्टर"]), ["superlative"]);
    assert.deepEqual(ids(["100% गारंटी के साथ इलाज"]), ["guarantee"]);
    assert.deepEqual(ids(["बिना दर्द के इलाज"]), ["guarantee"]);
    assert.deepEqual(ids(["मुफ्त परामर्श शिविर"]), ["inducement"]);
    assert.deepEqual(ids(["सीमित समय का ऑफर"]), ["inducement"]);
    assert.deepEqual(ids(["हमारे खुश मरीज़ क्या कहते हैं"]), ["testimonial"]);
    assert.deepEqual(ids(["पहले और बाद की तस्वीरें"]), ["before_after"]);
    assert.deepEqual(ids(["अपॉइंटमेंट बुक करें"]), ["solicitation"]);
  });

  it("stays quiet on ordinary patient-education copy", () => {
    const calm = [
      "Why sunscreen matters even on cloudy days",
      "The best time to apply sunscreen is 15 minutes before you step out.",
      "Our clinic offers skin and hair consultations.",
      "Hair fall is common during the monsoon; here is what you can do.",
      "Save this for later",
      "Clinic timings and contact",
      "क्या बारिश में बाल ज़्यादा झड़ते हैं? जानिए कारण",
      "धूप में निकलने से पहले सनस्क्रीन लगाएँ",
      "किसी भी इलाज से पहले डॉक्टर से सलाह लें",
    ];
    assert.deepEqual(ids(calm), []);
  });

  it("matches whole words only, including next to Devanagari text", () => {
    assert.deepEqual(ids(["Offer ends today"]), ["inducement"]);
    assert.deepEqual(ids(["bestseller of the season"]), []);
    assert.deepEqual(ids(["गारंटी!"]), ["guarantee"]);
    assert.deepEqual(ids(["गारंटीशुदा"]), [], "a longer word is not the same word");
  });

  it("reports each rule once even when several fields trigger it", () => {
    const found = checkCompliance(["Free consultation", "Free check-up camp", "50% off"], "nmc-india");
    assert.equal(found.filter((f) => f.ruleId === "inducement").length, 1);
  });

  it("gives the prompt rules and defaults only to the clinic types it was drafted for", () => {
    assert.ok(compliancePromptLines("nmc-india").some((l) => /testimonial/i.test(l)));
    assert.deepEqual(complianceDefaults("healthcare-skin"), { ruleset: "nmc-india", aiMark: true, doctorFooter: true });
    assert.deepEqual(complianceDefaults("healthcare-physician"), { ruleset: "nmc-india", aiMark: true, doctorFooter: true });
    assert.deepEqual(complianceDefaults("restaurant"), { ruleset: "none", aiMark: false, doctorFooter: false });
  });
});

describe("Idea prompts for regulated businesses", () => {
  const ctxFor = (ruleset: "none" | "nmc-india") => ({ workspace: { details: { compliance: { ruleset } } } }) as unknown as Parameters<typeof ideaRules>[0];

  it("add the advertising rules for clinics and nothing for other businesses", async () => {
    assert.equal(ideaRules(ctxFor("none")), "");
    const rules = ideaRules(ctxFor("nmc-india"));
    assert.match(rules, /testimonials/i);
    assert.match(rules, /educational or factual/);
  });
});

describe("Compliance when the industry changes", () => {
  const nmc = { ruleset: "nmc-india", aiMark: false, doctorFooter: true } as const;
  it("only changes across the regulated line", () => {
    assert.equal(complianceAfterIndustryChange(nmc, "healthcare-skin", "healthcare-skin"), null);
    assert.equal(complianceAfterIndustryChange(nmc, "healthcare-skin", "healthcare-physician"), null, "clinic to clinic keeps the doctor's own switches");
    assert.deepEqual(complianceAfterIndustryChange(nmc, "healthcare-skin", "restaurant"), complianceDefaults("restaurant"));
    assert.deepEqual(complianceAfterIndustryChange({ ruleset: "none", aiMark: false, doctorFooter: false }, "restaurant", "healthcare-skin"), complianceDefaults("healthcare-skin"));
    assert.equal(complianceAfterIndustryChange({ ruleset: "none", aiMark: false, doctorFooter: false }, "restaurant", "fitness"), null);
  });
});
