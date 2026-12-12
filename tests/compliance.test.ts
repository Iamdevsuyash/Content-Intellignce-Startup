/** Compliance check: flags the claim-shaped wording of the NMC 2026 notice in English and Hindi, and stays quiet on ordinary copy. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ideaRules } from "../src/lib/ai/services/discover-trends";
import { checkCompliance, complianceAfterIndustryChange, compliancePromptLines, complianceDefaults, compliantIdeas, isAyush, rulesFor } from "../src/lib/compliance";
import { FEATURES } from "../src/lib/features";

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
    for (const spelling of ["before-and-after", "before & after", "before/after", "before - after", "Before vs. after"]) assert.deepEqual(ids([`Our ${spelling} gallery`]), ["before_after"], spelling);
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

  it("gives the prompt rules and defaults to every clinic type, and to nothing else", () => {
    assert.ok(compliancePromptLines("nmc-india").some((l) => /testimonial/i.test(l)));
    for (const clinic of ["healthcare-skin", "healthcare-physician", "healthcare-dental", "healthcare-physio", "healthcare-clinic"] as const) {
      assert.deepEqual(complianceDefaults(clinic), { ruleset: "nmc-india", aiMark: true, doctorFooter: true }, clinic);
    }
    assert.deepEqual(complianceDefaults("restaurant"), { ruleset: "none", aiMark: false, doctorFooter: false });
  });

  it("drops ideas that break the rules, and keeps every idea without a ruleset", () => {
    // Two of these came back from a live trend match for a dental clinic.
    const ideas = [
      "Create a carousel highlighting early warning signs of gum disease.",
      "Post a before-and-after case breakdown of teeth straightening.",
      "Announce a Diwali offer on teeth whitening.",
      "Share what our happy patients say about root canal treatment.",
    ];
    assert.deepEqual(compliantIdeas(ideas, "nmc-india"), [ideas[0]]);
    assert.deepEqual(compliantIdeas(ideas, "none"), ideas);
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

  it("moves between NMC and AYUSH rules and keeps the doctor's own switches", () => {
    assert.deepEqual(complianceAfterIndustryChange(nmc, "healthcare-skin", "healthcare-homeopathy"), { ...nmc, ruleset: "ayush-india" });
    assert.deepEqual(complianceAfterIndustryChange({ ...nmc, ruleset: "ayush-india" }, "healthcare-ayurveda", "healthcare-dental"), nmc);
    assert.equal(complianceAfterIndustryChange({ ...nmc, ruleset: "ayush-india" }, "healthcare-ayurveda", "healthcare-homeopathy"), null);
  });
});

describe("Compliance check (ayush-india)", () => {
  const withDmr = (on: boolean, run: () => void) => {
    const before = FEATURES.ayushRules;
    FEATURES.ayushRules = on;
    try {
      run();
    } finally {
      FEATURES.ayushRules = before;
    }
  };
  const dmr = (texts: string[]) => checkCompliance(texts, "ayush-india").filter((f) => f.ruleId === "dmr_scheduled").map((f) => f.matched);

  it("gives homeopathy and Ayurveda the AYUSH ruleset, with the NMC rules named as applied by Sitare", () => {
    assert.ok(isAyush("healthcare-homeopathy") && isAyush("healthcare-ayurveda") && !isAyush("healthcare-skin"));
    assert.deepEqual(complianceDefaults("healthcare-homeopathy"), { ruleset: "ayush-india", aiMark: true, doctorFooter: true });
    const [superlative] = checkCompliance(["Best homeopathy clinic in Chinhat"], "ayush-india");
    assert.equal(superlative.ruleId, "superlative");
    assert.match(superlative.clause, /applied to AYUSH clinics by Sitare/);
  });

  it("flags claims to treat a scheduled condition in English, Hindi and Hinglish while the flag is on", () => {
    withDmr(true, () => {
      for (const claim of [
        "Homeopathic treatment for kidney stones",
        "Kidney stone treatment without surgery",
        "We cure piles naturally",
        "Ayurvedic medicine for diabetes",
        "Get rid of baldness",
        "Remedy for irregular periods",
        "पथरी का इलाज",
        "बवासीर की दवा",
        "डायबिटीज़ को जड़ से ठीक करें",
        "pathri ka ilaj",
        "bawasir ki dawa",
      ]) assert.equal(dmr([claim]).length, 1, claim);
    });
  });

  it("lets education about a condition through", () => {
    withDmr(true, () => {
      for (const fine of [
        "Why kidney stones form and how much water to drink",
        "Diabetes: 5 habits that help keep sugar in range",
        "पथरी क्यों बनती है",
        "Treatment of seasonal allergies starts with a consultation",
        "Homeopathy for children who fall ill often",
      ]) assert.deepEqual(dmr([fine]), [], fine);
    });
  });

  it("shows no Drugs and Magic Remedies finding while the flag is off, but still steers the prompt", () => {
    withDmr(false, () => {
      assert.deepEqual(dmr(["Homeopathic treatment for kidney stones"]), []);
      assert.ok(!rulesFor("ayush-india").some((r) => r.id === "dmr_scheduled"));
    });
    withDmr(true, () => assert.ok(rulesFor("ayush-india").some((r) => r.id === "dmr_scheduled")));
    assert.ok(compliancePromptLines("ayush-india").some((l) => /kidney stones/.test(l)));
    assert.ok(!compliancePromptLines("nmc-india").some((l) => /kidney stones/.test(l)));
    assert.equal(rulesFor("nmc-india").some((r) => r.id === "dmr_scheduled"), false);
  });
});
