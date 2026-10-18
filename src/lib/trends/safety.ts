import { festivalNames } from "./events";

/**
 * Cheap brand-safety prefilter, run before any LLM call. Catches the obvious cases (deaths,
 * disasters, crime, violence, partisan politics, communal conflict, adult content, gambling and
 * substances, health scares and misinformation) in English and common Hindi words; the matching
 * LLM applies the full policy on what is left. Words that are also everyday Hindi or Hinglish
 * ("aap", "fir") or that clinics post about ("heart attack") are left out on purpose.
 */
interface Rule {
  re: RegExp;
  reason: string;
  /** Plain religion words pass when the text names a known festival ("Diwali at the mandir"). */
  festivalOk?: boolean;
}

const RULES: Rule[] = [
  { re: /\b(dead|death|deaths|dies|died|killed|killing|kills|murder|suicide|funeral|body found|mourns?|condolences?|rip|passed away)\b|मौत|निधन|हत्या/i, reason: "death or tragedy" },
  {
    re: /\b(rape|assault|molest\w*|abuse|harass\w*|kidnap\w*|acid attack|arrest|arrested|police|court|verdict|fir (registered|lodged|filed)|loot|robbery|scam|fraud|probe|wrong[- ]surgery|medical negligence)\b|बलात्कार|गिरफ्तार/i,
    reason: "crime or legal case",
  },
  {
    re: /\b(accident|crash|collapse|blast|explosion|flood|floods|earthquake|cyclone|landslide|stampede|drown(ed)?|derail(ed)?|injured|food poisoning|fire|fires|wildfire)\b|हादसा|दुर्घटना/i,
    reason: "accident or disaster",
  },
  { re: /\b(war|terror|terrorist|(?<!heart |panic |asthma )attack|shooting|militant|missile|bomb|violence|ceasefire)\b/i, reason: "violence or war" },
  {
    re: /\b(election|elections|poll|polls|bjp|congress|aam aadmi party|samajwadi|tmc|minister|mla|modi|rahul gandhi|kejriwal|rally|protest|bandh|parliament|lok sabha|rajya sabha)\b|भाजपा|कांग्रेस|चुनाव|मुख्यमंत्री|प्रधानमंत्री/i,
    reason: "politics",
  },
  { re: /\b(communal|caste|riot|riots|demolish\w*|demolition|bulldozer)\b/i, reason: "communal" },
  { re: /\b(hindu|muslim|islam|mosque|masjid|religious)\b/i, reason: "religion", festivalOk: true },
  { re: /\b(nsfw|porn|nude|onlyfans|adult content|xxx|escort|betting|gambl\w*|casino|satta|lottery|drug abuse|narcotics|cocaine|heroin|ganja|liquor)\b/i, reason: "adult, gambling or substances" },
  {
    re: /\b(outbreak|virus|epidemic|pandemic|miracle (cure|treatment|remedy)|cures? (cancer|diabetes|aids|hiv)|cure for (cancer|diabetes|aids|hiv)|vaccines? (cause|causes|hoax|kill)|anti-?vaxx?)\b/i,
    reason: "health scare or misinformation",
  },
];

const FESTIVALS = festivalNames();

/** Why a text is unsafe, or null. Riots, crime and politics block even next to a festival name. */
export function unsafeReason(text: string): string | null {
  const lower = text.toLowerCase();
  const festival = FESTIVALS.some((f) => lower.includes(f));
  for (const rule of RULES) {
    if (rule.festivalOk && festival) continue;
    if (rule.re.test(text)) return rule.reason;
  }
  return null;
}

export function isObviouslyUnsafe(...texts: string[]): boolean {
  return texts.some((t) => unsafeReason(t) !== null);
}
