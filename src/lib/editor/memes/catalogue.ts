/**
 * Famous Indian meme formats the editor can suggest. Pure data: no files, no network, no AI.
 *
 * What is stored is the *format*, never someone else's picture or post: a name, where it comes from, who
 * it suits, the words that find it in a scraped feed, what to search for to find its famous picture
 * (`faces.ts` looks it up live, when the owner asks), and a few short captions written for it. A caption
 * goes onto the editor's caption-bar meme card (`meme-templates.ts`), drawn by us in the brand's colours,
 * so nothing here is copied from a meme page and every caption is ours to use. `{item}` is filled with what
 * the owner types (a product, a service), else the business name. A caption must fit a card blank
 * (`FIELD_MAX_CHARS`, 60) with a 20-character blank; the tests check it.
 *
 * Edit freely: adding a format is one entry. Keep captions short, in everyday words, and free of
 * politics, religion, caste and anything about real people's looks (the tests check the length and that
 * every format has both languages).
 */
import type { Industry } from "@/lib/types";

export type MemeLanguage = "en" | "hi";

export interface MemeFormat {
  id: string;
  /** The format's common name, shown to the owner. */
  name: string;
  /** The film or show people know it from (a pointer, not a licence). */
  origin: string;
  /**
   * What to search for to find the famous picture people know the format by (the face and its dialogue), or null
   * for a format with no one famous picture ("Monday vs weekend"). See `faces.ts`.
   */
  faceQuery: string | null;
  /** Industries it suits; "any" suits everyone at a lower rank. */
  industries: Industry[] | "any";
  /** Lowercase phrases that mark a post in a meme feed as using this format. */
  keywords: string[];
  /** Plain words that make it a better fit when the owner's description or tags contain one. */
  fit: string[];
  /** Short captions per language. `{item}` is the owner's typed blank. */
  captions: Record<MemeLanguage, string[]>;
}

export const MEME_FORMATS: MemeFormat[] = [
  {
    id: "baburao-style",
    name: "Baburao style",
    origin: "Hera Pheri",
    faceQuery: "babu bhaiya hera pheri meme template",
    industries: "any",
    keywords: ["hera pheri", "baburao", "babu bhaiya", "babu rao", "utha le re baba", "ye babu rao ka style"],
    fit: ["offer", "discount", "sale", "price", "shop", "store"],
    captions: {
      en: ["Ye {item} ka style hai, Baburao!", "Other shops: full price. Us: Baburao style"],
      hi: ["ये {item} का स्टाइल है, बाबू भैया!", "बाकी दुकानें: पूरा दाम। हम: बाबूराव स्टाइल"],
    },
  },
  {
    id: "double-paisa",
    name: "25 din mein paisa double",
    origin: "Phir Hera Pheri",
    faceQuery: "25 din me paisa double meme template",
    industries: ["finance", "ecommerce", "real-estate", "education"],
    keywords: ["paisa double", "25 din", "phir hera pheri", "double paisa", "get rich quick"],
    fit: ["save", "invest", "loan", "emi", "plan", "course", "property", "deal"],
    captions: {
      en: ["25 din mein paisa double? Us: honest {item}", "No double. Just a fair deal."],
      hi: ["25 दिन में डबल? हम: ईमानदार {item}", "डबल नहीं, बस सही डील"],
    },
  },
  {
    id: "gada-electronics",
    name: "Jethalal's shop",
    origin: "Taarak Mehta Ka Ooltah Chashmah",
    faceQuery: "jethalal meme template",
    industries: ["ecommerce", "restaurant", "beauty", "personal-brand"],
    keywords: ["jethalal", "jetha", "gada electronics", "taarak mehta", "tmkoc", "babita ji", "champaklal"],
    fit: ["shop", "store", "customer", "stock", "new", "arrival", "order"],
    captions: {
      en: ["Kuch naya hai? Me: {item} abhi aaya hai", "Jethalal when someone asks for {item}"],
      hi: ["कुछ नया है? मैं: {item} अभी आया है", "जेठालाल जब कोई {item} माँगे"],
    },
  },
  {
    id: "rasode-mein-kaun-tha",
    name: "Rasode mein kaun tha?",
    origin: "Saath Nibhaana Saathiya",
    faceQuery: "rasode mein kaun tha meme template",
    industries: ["restaurant"],
    keywords: ["rasode", "gopi bahu", "kokila", "saath nibhana", "rasoda"],
    fit: ["food", "kitchen", "chef", "recipe", "menu", "cook", "sweet", "cafe"],
    captions: {
      en: ["Rasode mein kaun tha? The chef.", "Who made this {item}? Also the chef"],
      hi: ["रसोड़े में कौन था? शेफ़।", "ये {item} किसने बनाया? शेफ़ ने"],
    },
  },
  {
    id: "kaleen-bhaiya-calm",
    name: "Calm like Kaleen Bhaiya",
    origin: "Mirzapur",
    faceQuery: "kaleen bhaiya mirzapur meme template",
    industries: "any",
    keywords: ["kaleen bhaiya", "mirzapur", "munna bhaiya", "guddu pandit", "tripathi"],
    fit: ["quality", "trusted", "premium", "service"],
    captions: {
      en: ["Quality {item} takes its time", "Sab kuch time pe, quality ke saath"],
      hi: ["अच्छा {item} वक़्त लेता है", "सब कुछ टाइम पे, क्वालिटी के साथ"],
    },
  },
  {
    id: "sharma-ji-ka-beta",
    name: "Sharma ji ka beta",
    origin: "Everyday Indian parents",
    faceQuery: null,
    industries: ["education", "fitness", "personal-brand", "beauty"],
    keywords: ["sharma ji", "sharmaji", "sharma ji ka beta", "padosi ka beta", "parents comparison"],
    fit: ["marks", "result", "student", "gym", "fit", "skin", "glow", "coach"],
    captions: {
      en: ["Sharma ji ka beta did {item}. Your turn", "Be the Sharma ji ka beta of your street"],
      hi: ["शर्मा जी के बेटे ने {item} कर लिया", "अपनी गली के शर्मा जी के बेटे बनो"],
    },
  },
  {
    id: "all-is-well",
    name: "All is well",
    origin: "3 Idiots",
    faceQuery: "all is well 3 idiots meme template",
    industries: ["healthcare-dental", "healthcare-clinic", "healthcare-skin", "healthcare-physician", "healthcare-physio", "healthcare-homeopathy", "healthcare-ayurveda", "education", "fitness"],
    keywords: ["all is well", "3 idiots", "rancho", "aal izz well", "three idiots", "chatur", "silencer"],
    fit: ["health", "care", "doctor", "treatment", "check", "clinic", "exam", "stress", "pain"],
    captions: {
      en: ["Bol: all is well. Then book {item}", "Aal izz well, once {item} is sorted"],
      hi: ["बोल: ऑल इज़ वेल। फिर {item} बुक कर", "ऑल इज़ वेल, जब {item} हो जाए"],
    },
  },
  {
    id: "jaadu-ki-jhappi",
    name: "Jaadu ki jhappi",
    origin: "Munna Bhai M.B.B.S.",
    faceQuery: "munna bhai jaadu ki jhappi meme template",
    industries: ["healthcare-dental", "healthcare-clinic", "healthcare-skin", "healthcare-physician", "healthcare-physio", "healthcare-homeopathy", "healthcare-ayurveda"],
    keywords: ["munna bhai", "jaadu ki jhappi", "circuit", "mbbs", "lage raho"],
    fit: ["patient", "doctor", "care", "kind", "clinic", "checkup"],
    captions: {
      en: ["Kind words first, then {item}", "Some cures need {item}, not a jhappi"],
      hi: ["पहले प्यार से बात, फिर {item}", "कभी जादू की झप्पी नहीं, {item} चाहिए"],
    },
  },
  {
    id: "dekh-raha-hai-binod",
    name: "Dekh raha hai Binod",
    origin: "Panchayat (TVF)",
    faceQuery: "dekh raha hai binod meme template",
    industries: "any",
    keywords: ["binod", "dekh raha hai", "vinod", "dekh rha hai binod"],
    fit: ["new", "launch", "offer", "arrival", "deal"],
    captions: {
      en: ["Dekh raha hai Binod? {item} is back", "Binod, yeh {item} kitna sasta hai"],
      hi: ["देख रहा है बिनोद? {item} वापस आ गया", "बिनोद, ये {item} कितना सस्ता है"],
    },
  },
  {
    id: "kitne-aadmi-the",
    name: "Kitne aadmi the?",
    origin: "Sholay",
    faceQuery: "kitne aadmi the gabbar sholay meme template",
    industries: "any",
    keywords: ["kitne aadmi the", "sholay", "gabbar", "arre o samba", "jo darr gaya"],
    fit: ["customer", "crowd", "queue", "busy", "sold"],
    captions: {
      en: ["Kitne {item} bache the? Sirf kuch hi", "Kitne log aaye the? Poori line thi"],
      hi: ["कितने {item} बचे थे? बस कुछ ही", "कितने लोग आए थे? पूरी लाइन थी"],
    },
  },
  {
    id: "mere-paas",
    name: "Mere paas maa hai",
    origin: "Deewaar",
    faceQuery: "mere paas maa hai deewar meme template",
    industries: ["ecommerce", "real-estate", "restaurant", "beauty", "personal-brand"],
    keywords: ["mere paas maa hai", "mere paas", "deewar", "deewaar", "mere pass"],
    fit: ["own", "have", "collection", "stock", "home", "flat"],
    captions: {
      en: ["Unke paas gaadi hai. Mere paas {item} hai", "Mere paas {item} hai. Tumhare paas?"],
      hi: ["उनके पास गाड़ी है। मेरे पास {item} है", "मेरे पास {item} है। तुम्हारे पास?"],
    },
  },
  {
    id: "i-am-out",
    name: "I'm out / Deal",
    origin: "Shark Tank India",
    faceQuery: "shark tank india i am out meme template",
    industries: ["finance", "ecommerce", "personal-brand", "education", "real-estate"],
    keywords: ["shark tank", "i'm out", "im out", "deal", "ashneer", "anupam", "peyush", "namita", "aman gupta"],
    fit: ["business", "startup", "price", "offer", "margin", "deal", "loan"],
    captions: {
      en: ["Price? {item}. Shark: deal!", "Other prices: I'm out. Ours: deal"],
      hi: ["दाम? {item}। शार्क: डील!", "बाकी दाम: मैं आउट। हमारा: डील"],
    },
  },
  {
    id: "main-apni-favourite",
    name: "Main apni favourite hoon",
    origin: "Jab We Met",
    faceQuery: "main apni favourite hoon jab we met meme template",
    industries: ["beauty", "fitness", "personal-brand", "healthcare-skin"],
    keywords: ["main apni favourite", "jab we met", "geet", "apni favourite hoon"],
    fit: ["glow", "self", "care", "look", "skin", "hair", "gym", "style"],
    captions: {
      en: ["Main apni favourite hoon. {item} day!", "Self care is {item}. Apni favourite hoon"],
      hi: ["मैं अपनी फेवरेट हूँ। आज {item}!", "सेल्फ़ केयर यानी {item}"],
    },
  },
  {
    id: "seventy-minutes",
    name: "Sattar minute",
    origin: "Chak De! India",
    faceQuery: "sattar minute chak de india meme template",
    industries: ["fitness", "education", "personal-brand"],
    keywords: ["sattar minute", "70 minute", "chak de", "kabir khan", "seventy minutes"],
    fit: ["train", "workout", "gym", "batch", "class", "practice", "coach"],
    captions: {
      en: ["Sattar minute hain. {item} shuru karo", "Sattar minute, {item}, no excuses"],
      hi: ["सत्तर मिनट हैं। {item} शुरू करो", "सत्तर मिनट, {item}, कोई बहाना नहीं"],
    },
  },
  {
    id: "dhoni-finisher",
    name: "Finisher mode",
    origin: "Indian cricket",
    faceQuery: "dhoni meme template",
    industries: ["fitness", "finance", "education", "ecommerce"],
    keywords: ["dhoni", "finisher", "helicopter shot", "thala", "msd", "kohli", "chase master"],
    fit: ["last", "deadline", "ends", "final", "goal", "target"],
    captions: {
      en: ["Last day for {item}? Finisher mode on", "{item} sorted, Dhoni style"],
      hi: ["{item} का आख़िरी दिन? फ़िनिशर मोड ऑन", "{item} हो गया, धोनी स्टाइल"],
    },
  },
  {
    id: "simran-ja",
    name: "Ja Simran ja",
    origin: "Dilwale Dulhania Le Jayenge",
    faceQuery: "ja simran ja ddlj meme template",
    industries: ["fitness", "beauty", "personal-brand", "restaurant", "real-estate"],
    keywords: ["ja simran", "ddlj", "dilwale dulhania", "simran", "palat", "raj"],
    fit: ["life", "treat", "weekend", "try", "enjoy"],
    captions: {
      en: ["Ja Simran, ja. Try the {item}", "Palat. If you looked back, {item} is yours"],
      hi: ["जा सिमरन जा, {item} चख ले", "पलट। पलटी तो {item} तेरा"],
    },
  },
  {
    id: "chai-break",
    name: "Chai pe charcha",
    origin: "Everyday India",
    faceQuery: null,
    industries: "any",
    keywords: ["chai", "chai pe", "tea break", "cutting chai", "chai lover"],
    fit: ["tea", "chai", "morning", "break", "snack", "cafe"],
    captions: {
      en: ["Chai pe charcha: why {item} is worth it", "Chai ready. {item} ready. What else?"],
      hi: ["चाय पे चर्चा: {item} क्यों ज़रूरी है", "चाय तैयार। {item} तैयार। और क्या?"],
    },
  },
  {
    id: "monday-mood",
    name: "Monday vs weekend",
    origin: "Office life in India",
    faceQuery: null,
    industries: "any",
    keywords: ["monday", "weekend", "friday", "salary", "month end", "payday", "emi", "office"],
    fit: ["weekend", "salary", "offer", "sale"],
    captions: {
      en: ["Salary day: aaj {item} pakka", "Month end: me. Salary day: me + {item}"],
      hi: ["सैलरी डे: आज {item} पक्का", "महीने का आख़िर: मैं। सैलरी: मैं और {item}"],
    },
  },
];

export function formatById(id: string): MemeFormat | undefined {
  return MEME_FORMATS.find((m) => m.id === id);
}
