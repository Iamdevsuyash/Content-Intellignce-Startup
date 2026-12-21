/**
 * Advertising-compliance checks for regulated businesses. Two rule sets exist: `ayush-india` for
 * homeopathy and Ayurveda clinics (see `DMR_RULES` below), and `nmc-india`, drawn from the NMC public notice R-13014/01/2024-Ethics of 06/10/2026 ("Guidelines
 * on Ethical Advertising and Public Communication by Hospitals/Medical Institutions and Registered
 * Medical Practitioners"). Clause numbers below are that notice's.
 *
 * The check only warns (a product decision): it explains what looks risky and why, and the doctor
 * decides. Patterns are heuristics over English and Hindi text, so they can miss wording and can
 * flag harmless uses; they support, not replace, the doctor's own judgement and legal advice.
 */
import { FEATURES } from "@/lib/features";
import type { ComplianceRuleset, ComplianceSettings, Industry } from "@/lib/types";

export type Localized = { en: string; hi: string };

export interface ComplianceRule {
  id: string;
  clause: string;
  title: Localized;
  advice: Localized;
  /** Case-insensitive patterns, already wrapped for Unicode word edges (see `phrase`). */
  patterns: RegExp[];
}

export interface ComplianceFinding {
  ruleId: string;
  clause: string;
  title: Localized;
  advice: Localized;
  /** The text that triggered the rule. */
  matched: string;
}

/**
 * Builds a pattern that matches `source` only as whole words. `\b` does not work for Devanagari
 * (it only knows ASCII word characters), so the edges are explicit letter/mark/digit lookarounds.
 */
function phrase(source: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${source})(?![\\p{L}\\p{M}\\p{N}])`, "iu");
}

const CLAUSE = "NMC 2026";

export const NMC_RULES: ComplianceRule[] = [
  {
    id: "superlative",
    clause: `${CLAUSE} cl. 8.1(iii), 8.1(ix)`,
    title: { en: "Superlative or comparative claim", hi: "सबसे अच्छा / नंबर 1 जैसा दावा" },
    advice: {
      en: 'Words like "best", "No.1", "leading" or "most trusted" are listed as prohibited unless independently verifiable. Describe what the clinic does instead.',
      hi: '"सबसे अच्छा", "नंबर 1", "अग्रणी" जैसे शब्द तब तक मना हैं जब तक उन्हें स्वतंत्र रूप से सिद्ध न किया जा सके। इसके बजाय बताइए कि क्लिनिक क्या करता है।',
    },
    patterns: [
      phrase("best\\s(?:\\p{L}+\\s){0,2}(?:doctors?|clinics?|dermatologists?|physicians?|hospitals?|treatments?|centre|center)|best\\s(?:care|results?|in\\s\\p{L}+)|no\\.?\\s?1|number\\s?(?:one|1)|#\\s?1|leading\\s(?:\\p{L}+\\s){0,2}(?:doctors?|clinics?|dermatologists?|physicians?|hospitals?|centre|center|specialists?|providers?)|top[- ]rated|top\\s(?:doctor|clinic|dermatologist|specialist)|most\\s(?:trusted|popular|advanced)|unmatched|unrivall?ed|finest|premier|award[- ]winning|world[- ]class"),
      phrase("सबसे\\s(?:अच्छा|अच्छी|अच्छे|बेहतर|बढ़िया|भरोसेमंद)\\s(?:डॉक्टर|क्लिनिक|इलाज|अस्पताल|त्वचा\\sरोग\\sविशेषज्ञ|विशेषज्ञ)|सर्वश्रेष्ठ|सर्वोत्तम|नंबर\\s?(?:1|वन|एक)|नं\\.?\\s?1|अग्रणी|बेमिसाल|बेजोड़"),
    ],
  },
  {
    id: "guarantee",
    clause: `${CLAUSE} cl. 8.1(iii), 8.1(vi)`,
    title: { en: "Guaranteed result, cure or painless claim", hi: "गारंटी, पक्के इलाज या दर्द-रहित का दावा" },
    advice: {
      en: 'Guaranteed cures, "100% success", "painless" or "miracle" claims are prohibited; they create unrealistic expectations. Say what the treatment is and that results vary.',
      hi: '"गारंटी", "100% सफलता", "दर्द-रहित" या "चमत्कारी" जैसे दावे मना हैं क्योंकि वे अवास्तविक उम्मीदें जगाते हैं। इलाज क्या है यह बताइए और यह भी कि नतीजे अलग-अलग हो सकते हैं।',
    },
    patterns: [
      phrase("guarantee[ds]?|100\\s?%\\s?(?:success|cure|safe|results?|effective)|(?:permanent|complete|total|sure)\\s(?:cure|solution|relief)|cure[sd]?\\s(?:in|within)\\s\\d+|painless|pain[- ]free|miracle|miraculous|secret\\s(?:remedy|formula)|risk[- ]free|no\\s(?:side\\s?effects?)"),
      phrase("गारंटी(?:ड)?|100\\s?%|पक्का\\s?इलाज|पक्की\\s?गारंटी|दर्द\\s?रहित|बिना\\s?दर्द(?:\\sके)?|बिलकुल\\s?दर्द\\s?नहीं|चमत्कारी?|चमत्कार|जड़\\s?से\\s?(?:खत्म|ख़त्म|इलाज)|स्थायी\\s?(?:इलाज|समाधान)|कोई\\s?साइड\\s?इफेक्ट\\s?नहीं"),
    ],
  },
  {
    id: "inducement",
    clause: `${CLAUSE} cl. 8.1(x)`,
    title: { en: "Discount, free offer or limited-time inducement", hi: "छूट, मुफ़्त ऑफ़र या सीमित-समय का प्रलोभन" },
    advice: {
      en: "Discounts, free consultations or procedures, coupons and limited-period offers that may push unnecessary consultations are prohibited. Fees may be stated factually.",
      hi: "छूट, मुफ़्त परामर्श या प्रक्रिया, कूपन और सीमित-समय के ऑफ़र, जो गैर-ज़रूरी परामर्श को बढ़ावा दें, मना हैं। फ़ीस तथ्य के रूप में बताई जा सकती है।",
    },
    patterns: [
      phrase("free\\s(?:consultation|consult|check[- ]?up|checkup|screening|camp|test|tests|treatment|procedure|session|trial|demo|visit)|discount(?:s|ed)?|\\d+\\s?%\\s?(?:off|discount)|(?:special|festive|diwali|holi|exclusive|new)\\s(?:offers?|price|deal)|offer\\s(?:ends|valid)|limited[- ](?:time|period|slots?|seats?|offer)|cash[- ]?back|coupon|voucher|giveaway|contest|refer(?:ral)?\\s(?:a\\sfriend|bonus|reward)|combo\\s(?:offer|pack)"),
      phrase("मुफ़?्त|फ़्री|फ्री|छूट|ऑफ़र|ऑफर|डिस्काउंट|सीमित\\s?समय|कैशबैक|कूपन"),
    ],
  },
  {
    id: "testimonial",
    clause: `${CLAUSE} cl. 8.1(v), 8.1(xi), 3.2 Expl. V, 6.2`,
    title: { en: "Patient testimonial, review or success story", hi: "मरीज़ की प्रशंसा, रिव्यू या सफलता की कहानी" },
    advice: {
      en: "Patient testimonials, endorsements, reviews and success stories may not be requested or shared for promotion, even with the patient's consent.",
      hi: "मरीज़ों के प्रशंसापत्र, समर्थन, रिव्यू और सफलता की कहानियाँ प्रचार के लिए माँगना या साझा करना मना है, मरीज़ की सहमति होने पर भी।",
    },
    patterns: [
      phrase("testimonials?|patient\\s(?:stor(?:y|ies)|reviews?|feedback|experience)|our\\s(?:patients|clients)\\s(?:say|love|trust|recommend)|(?:happy|satisfied)\\s(?:patients|clients|customers)|success\\sstor(?:y|ies)|5[- ]star|five[- ]star|rated\\s\\d"),
      phrase("प्रशंसापत्र|मरीज़?\\s?(?:की|के)\\s(?:कहानी|राय|अनुभव|रिव्यू)|मरीज़ों?\\s(?:की|के)\\s(?:कहानी|राय|अनुभव|रिव्यू)|खुश\\s(?:मरीज़?|मरीज़ों?|ग्राहक)|सफलता\\sकी\\sकहानी"),
    ],
  },
  {
    id: "before_after",
    clause: `${CLAUSE} cl. 8.1(v), 6.2`,
    title: { en: "Before-and-after or results", hi: "पहले-और-बाद या नतीजों की तस्वीरें" },
    advice: {
      en: "Before-and-after photos, surgical results and personal success stories are prohibited except for scientific or educational use with anonymised patient consent.",
      hi: "पहले-और-बाद की तस्वीरें, सर्जरी के नतीजे और सफलता की कहानियाँ मना हैं, सिवाय वैज्ञानिक या शैक्षणिक उपयोग के, जिसमें मरीज़ की पहचान छिपाकर सहमति ली गई हो।",
    },
    patterns: [
      phrase("before[\\s-]*(?:and|&|/|\\+|vs\\.?)?[\\s-]*after|transformations?|results?\\sphotos?|real\\sresults"),
      phrase("पहले\\s?(?:और|व|/|-)\\s?बाद|ट्रांसफ़?ॉर्मेशन|ट्रांसफ़ॉर्मेशन"),
    ],
  },
  {
    id: "solicitation",
    clause: `${CLAUSE} cl. 8.1(i), 8.1(ii)`,
    title: { en: "Pushes patients to book (solicitation)", hi: "मरीज़ को बुकिंग के लिए प्रेरित करना" },
    advice: {
      en: 'Direct or indirect solicitation of patients and fear- or urgency-based marketing are prohibited. A factual line such as "Clinic timings and contact" is allowed; "Book now" can count as soliciting.',
      hi: 'मरीज़ों को सीधे या परोक्ष रूप से बुलाना और डर या जल्दबाज़ी वाला प्रचार मना है। "क्लिनिक का समय और संपर्क" जैसी तथ्य वाली पंक्ति ठीक है; "अभी बुक करें" को मरीज़ों को बुलाना माना जा सकता है।',
    },
    patterns: [
      phrase("book\\s(?:now|today|your|an?|online)(?:\\s(?:appointment|visit|consultation|slot|session))?|book\\s(?:appointment|consultation|a\\svisit)|call\\s(?:now|us\\s(?:now|today))|walk[- ]ins?\\swelcome|hurry|don'?t\\smiss|grab\\syour|slots?\\s(?:are\\s)?(?:filling|limited)|before\\sit'?s\\stoo\\slate|silent\\skiller|deadly|appointment\\sopen"),
      phrase("अभी\\s?(?:बुक|कॉल|संपर्क)(?:\\sकरें)?|आज\\sही\\s(?:बुक|कॉल|आएँ|आइए|मिलें)|अपॉइंटमेंट\\sबुक(?:\\sकरें)?|बहुत\\sदेर\\sहो|जानलेवा|साइलेंट\\sकिलर"),
    ],
  },
  {
    id: "patient_count",
    clause: `${CLAUSE} cl. 8.1(iii)`,
    title: { en: "Patient numbers or success rates", hi: "मरीज़ों की संख्या या सफलता दर" },
    advice: {
      en: "Boasting the number of patients treated, or personal success rates, is prohibited unless verifiable and non-promotional.",
      hi: "इलाज किए गए मरीज़ों की संख्या या सफलता दर का बखान मना है, जब तक वह सत्यापन-योग्य और गैर-प्रचारात्मक न हो।",
    },
    patterns: [
      phrase("\\d[\\d,]*\\+?\\s(?:happy\\s)?(?:patients|clients|customers|cases|surgeries|procedures)(?:\\s(?:treated|served|done|successfully))?|treated\\s\\d[\\d,]*\\+?|success\\srates?"),
      phrase("\\d[\\d,]*\\+?\\s(?:मरीज़?|मरीज़ों|मरीजों|केस|सर्जरी)|सफलता\\sदर"),
    ],
  },
];

/** Words of a medical claim, in English, Hindi and Hinglish. */
const CLAIM_EN = "cure[sd]?|curing|treat(?:s|ed|ing|ments?)?|remed(?:y|ies)|medicines?|heal(?:s|ed|ing)?|get\\srid\\sof|relief\\sfrom|reverse[sd]?|reversing|reversal|dissolve[sd]?|dissolving|eliminate[sd]?";
const CLAIM_HI = "इलाज|उपचार|दवा|दवाई|दवाइयाँ|छुटकारा|निजात|ठीक|ख़?त्म";
const CLAIM_HINGLISH = "ilaa?j|upchaa?r|dawa|dawai|davai|chh?utkara|nijaa?t|theek|thik|khatam";

/**
 * Conditions from the Schedule to the Drugs and Magic Remedies (Objectionable Advertisements) Act,
 * 1954, and its s. 3(c) (menstrual disorders). Not the whole Schedule: the conditions AYUSH clinics
 * near our pilot area actually advertise. NEEDS LEGAL REVIEW before the `ayushRules` flag goes on.
 */
const DMR_EN = "kidney\\sstones?|gall\\s?stones?|gall\\s?bladder\\sstones?|stones?\\sin\\sthe\\s(?:kidney|gall\\s?bladder|bladder)|piles|ha?emorrhoids|fistulae?|diabetes|obesity|baldness|premature\\s(?:greying|graying|ageing|aging)|(?:grey|gray|white)\\shair|leu[ck]oderma|vitiligo|impotence|erectile\\sdysfunction|infertility|sterility|epilepsy|paralysis|cancer|asthma|jaundice|high\\sblood\\spressure|hypertension|rheumatism|gout|menstrual\\s(?:disorders?|problems?|irregularit(?:y|ies))|irregular\\speriods";
const DMR_HI = "पथरी|बवासीर|भगंदर|मधुमेह|डायबिटीज़?|शुगर|मोटापा|मोटापे|गंजापन|गंजेपन|सफ़?ेद\\sबाल|सफ़?ेद\\sदाग|ल्यूकोडर्मा|नपुंसकता|बाँझपन|बांझपन|मिर्गी|लकवा|लकवे|कैंसर|दमा|अस्थमा|पीलिया|ब्लड\\sप्रेशर|हाई\\sबीपी|गठिया|मासिक\\sधर्म|अनियमित\\sपीरियड्स?";
const DMR_HINGLISH = "pathh?a?ri|[bv]awaa?s(?:ee|i)r|[bv]avaa?s(?:ee|i)r|madhumeh|motapa|ganjapan|safed\\sbaal|safed\\sdaag|lakwa|mirgi|pee?lia|piliya|gathiya";

/**
 * Drugs and Magic Remedies Act rules: a claim to treat a scheduled condition, not a mention of one.
 * "Why kidney stones form" passes; "kidney stone treatment" or "पथरी का इलाज" is flagged.
 */
export const DMR_RULES: ComplianceRule[] = [
  {
    id: "dmr_scheduled",
    clause: "Drugs & Magic Remedies Act 1954, s. 3 and Schedule",
    title: { en: "Claim to treat a condition the law lists", hi: "क़ानून में दर्ज बीमारी के इलाज का दावा" },
    advice: {
      en: "Advertisements may not claim to cure, treat or give a remedy for the conditions in the Act's schedule (such as kidney stones, piles, diabetes, obesity, baldness, leucoderma, infertility, paralysis or asthma) or to correct menstrual disorders. Explain the condition, everyday care and when to see a doctor instead.",
      hi: "विज्ञापन में क़ानून की सूची वाली बीमारियों (जैसे पथरी, बवासीर, डायबिटीज़, मोटापा, गंजापन, सफ़ेद दाग, बाँझपन, लकवा या दमा) या मासिक धर्म की गड़बड़ी को ठीक करने, उनके इलाज या दवा का दावा नहीं किया जा सकता। इसके बजाय बीमारी, रोज़ की देखभाल और डॉक्टर से कब मिलें, यह बताइए।",
    },
    patterns: [
      phrase(`(?:${CLAIM_EN})\\s(?:\\p{L}+\\s){0,3}(?:${DMR_EN})|(?:${DMR_EN})\\s(?:\\p{L}+\\s){0,2}(?:${CLAIM_EN})`),
      phrase(`(?:${DMR_HI})\\s(?:[\\p{L}\\p{M}]+\\s){0,3}(?:${CLAIM_HI})`),
      phrase(`(?:${DMR_HINGLISH})\\s(?:\\p{L}+\\s){0,3}(?:${CLAIM_HINGLISH})`),
    ],
  },
];

/**
 * AYUSH clinics (homeopathy, Ayurveda). Their councils (NCH, NCISM) have their own conduct rules,
 * not encoded here; Sitare applies the NMC rules as the nearest standard and says so in each clause.
 * The Drugs and Magic Remedies rules join them only while the `ayushRules` flag is on.
 */
const AYUSH_BASE_RULES: ComplianceRule[] = NMC_RULES.map((rule) => ({ ...rule, clause: `${rule.clause}, applied to AYUSH clinics by Sitare` }));

const RULESETS: Record<Exclude<ComplianceRuleset, "none">, () => ComplianceRule[]> = {
  "nmc-india": () => NMC_RULES,
  "ayush-india": () => (FEATURES.ayushRules ? [...AYUSH_BASE_RULES, ...DMR_RULES] : AYUSH_BASE_RULES),
};

export function rulesFor(ruleset: ComplianceRuleset): ComplianceRule[] {
  return ruleset === "none" ? [] : RULESETS[ruleset]();
}

const AYUSH_INDUSTRIES: Industry[] = ["healthcare-homeopathy", "healthcare-ayurveda"];

/** Homeopathy and Ayurveda: clinics under the AYUSH councils rather than the NMC. */
export function isAyush(industry: Industry): boolean {
  return AYUSH_INDUSTRIES.includes(industry);
}

/** Checks pieces of copy (headline, supporting line, CTA, caption, hashtags) and returns what looks risky, once per rule. */
export function checkCompliance(texts: string[], ruleset: ComplianceRuleset): ComplianceFinding[] {
  const rules = rulesFor(ruleset);
  if (!rules.length) return [];
  const haystacks = texts.map((t) => t.normalize("NFC")).filter(Boolean);
  const findings: ComplianceFinding[] = [];
  for (const rule of rules) {
    for (const text of haystacks) {
      const match = rule.patterns.map((p) => p.exec(text)).find(Boolean);
      if (match) {
        findings.push({ ruleId: rule.id, clause: rule.clause, title: rule.title, advice: rule.advice, matched: match[0] });
        break;
      }
    }
  }
  return findings;
}

/** Lines for a generation prompt so the copy avoids the risky wording to begin with. Empty when no rules apply. */
export function compliancePromptLines(ruleset: ComplianceRuleset): string[] {
  if (ruleset === "none") return [];
  // The Drugs and Magic Remedies line is always given to AYUSH clinics, flag or not: it only steers the
  // copy away from cure claims, while the flag decides whether the check shows a legal finding.
  const ayush = ruleset === "ayush-india";
  return [
    ayush
      ? "COMPLIANCE (India, AYUSH clinic: the NMC ethical-advertising guidelines 2026 and the Drugs and Magic Remedies Act 1954 apply): write patient EDUCATION and factual information, not promotion."
      : "COMPLIANCE (India, NMC ethical-advertising guidelines 2026 apply to this clinic): write patient EDUCATION and factual information, not promotion.",
    ...(ayush
      ? ["- Never claim to cure, treat, reverse or give a medicine or remedy for kidney stones, piles, diabetes, obesity, baldness or greying, leucoderma, infertility, impotence, epilepsy, paralysis, cancer, asthma, jaundice, blood pressure or menstrual disorders. Explain the condition, everyday care and when to see a doctor instead."]
      : []),
    '- Never use superlatives or comparisons ("best", "No.1", "leading", "most trusted"), guarantees, "100%" claims, "painless", "miracle" or "permanent cure" wording.',
    '- Never mention discounts, offers, "free" consultations or tests, coupons or limited-time deals.',
    "- Never use patient testimonials, reviews, success stories, before-and-after results, or counts of patients treated.",
    "- No fear-based or urgent wording. Do not invite booking.",
    '- The CTA must be informational or social, not a booking push: e.g. "Save this for later", "Share with your family", "Clinic timings and contact", "Ask your doctor".',
    "- State general health information, say results vary, and suggest consulting a qualified doctor for personal advice.",
  ];
}

/**
 * Compliance settings a new workspace starts with, by industry (the owner can change the two
 * switches). Every clinic type gets the NMC-based ruleset: dental (Dental Council of India) and other
 * councils forbid the same testimonials, offers and solicitation. AYUSH clinics get `ayush-india`.
 * Legal review is still open.
 */
export function complianceDefaults(industry: Industry): ComplianceSettings {
  if (isAyush(industry)) return { ruleset: "ayush-india", aiMark: true, doctorFooter: true };
  return industry.startsWith("healthcare-")
    ? { ruleset: "nmc-india", aiMark: true, doctorFooter: true }
    : { ruleset: "none", aiMark: false, doctorFooter: false };
}

/** Ideas whose wording breaks the ruleset (an offer, a before-and-after, a testimonial) are dropped, not shown. */
export function compliantIdeas(ideas: string[], ruleset: ComplianceRuleset): string[] {
  return ruleset === "none" ? ideas : ideas.filter((idea) => checkCompliance([idea], ruleset).length === 0);
}

/**
 * The compliance settings after a workspace's industry changes, or null to leave them alone. Only
 * crossing the line between a regulated and an unregulated kind of business changes them, so a
 * doctor's own switches survive a change between two clinic types.
 */
export function complianceAfterIndustryChange(current: ComplianceSettings, from: Industry, to: Industry): ComplianceSettings | null {
  if (from === to) return null;
  const next = complianceDefaults(to);
  if (next.ruleset === current.ruleset) return null;
  // Between two clinic types (say skin to homeopathy) only the ruleset changes; the doctor's switches stay.
  if (current.ruleset !== "none" && next.ruleset !== "none") return { ...current, ruleset: next.ruleset };
  return next;
}
