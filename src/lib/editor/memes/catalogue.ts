/**
 * Famous Indian meme formats the editor can suggest. Pure data: no files, no network, no AI.
 *
 * What is stored is the *format*, never someone else's picture or post: a name, where it comes from, who
 * it suits, the words that find it in a scraped feed, and a few short captions written for it. The editor
 * draws the caption itself in the common reel-meme layout (a caption strip over the footage), so nothing
 * here is copied from a meme page and every caption is ours to use. `{item}` is filled with what the
 * owner types (a product, a service); a caption that needs it is skipped when the blank is empty.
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
    industries: "any",
    keywords: ["hera pheri", "baburao", "babu bhaiya", "babu rao", "utha le re baba", "ye babu rao ka style"],
    fit: ["offer", "discount", "sale", "price", "shop", "store"],
    captions: {
      en: ["Ye {item} ka style hai, Baburao!", "Other shops: full price. Us: Baburao style offer"],
      hi: ["ये {item} का स्टाइल है, बाबू भैया!", "बाकी दुकानें: पूरा दाम। हम: बाबूराव स्टाइल ऑफर"],
    },
  },
  {
    id: "double-paisa",
    name: "25 din mein paisa double",
    origin: "Phir Hera Pheri",
    industries: ["finance", "ecommerce", "real-estate", "education"],
    keywords: ["paisa double", "25 din", "phir hera pheri", "double paisa", "get rich quick"],
    fit: ["save", "invest", "loan", "emi", "plan", "course", "property", "deal"],
    captions: {
      en: ["Them: 25 din mein paisa double. Us: honest {item}, no tricks", "Not 25 days. Not double. Just an honest, fair deal"],
      hi: ["वो: 25 दिन में पैसा डबल। हम: ईमानदार {item}, कोई चक्कर नहीं", "25 दिन नहीं, डबल नहीं। बस ईमानदार और सही डील"],
    },
  },
  {
    id: "gada-electronics",
    name: "Jethalal's shop",
    origin: "Taarak Mehta Ka Ooltah Chashmah",
    industries: ["ecommerce", "restaurant", "beauty", "personal-brand"],
    keywords: ["jethalal", "jetha", "gada electronics", "taarak mehta", "tmkoc", "babita ji", "champaklal"],
    fit: ["shop", "store", "customer", "stock", "new", "arrival", "order"],
    captions: {
      en: ["Customer: kuch naya hai? Me: {item} abhi aaya hai", "Jethalal when a customer asks for {item}"],
      hi: ["ग्राहक: कुछ नया आया? मैं: {item} अभी आया है", "जेठालाल जब कोई {item} माँगता है"],
    },
  },
  {
    id: "rasode-mein-kaun-tha",
    name: "Rasode mein kaun tha?",
    origin: "Saath Nibhaana Saathiya",
    industries: ["restaurant"],
    keywords: ["rasode", "gopi bahu", "kokila", "saath nibhana", "rasoda"],
    fit: ["food", "kitchen", "chef", "recipe", "menu", "cook", "sweet", "cafe"],
    captions: {
      en: ["Rasode mein kaun tha? The chef. Who made this {item}? Also the chef", "Kitchen mein kaun tha? Fresh {item}, that's who"],
      hi: ["रसोड़े में कौन था? शेफ़। ये {item} किसने बनाया? शेफ़ ने", "किचन में कौन था? ताज़ा {item}, और कौन"],
    },
  },
  {
    id: "kaleen-bhaiya-calm",
    name: "Calm like Kaleen Bhaiya",
    origin: "Mirzapur",
    industries: "any",
    keywords: ["kaleen bhaiya", "mirzapur", "munna bhaiya", "guddu pandit", "tripathi"],
    fit: ["quality", "trusted", "premium", "service"],
    captions: {
      en: ["Slow and steady. Quality {item} takes its time", "Sab kuch time pe, quality ke saath"],
      hi: ["धीरे-धीरे, पर बढ़िया। अच्छा {item} वक़्त लेता है", "सब कुछ टाइम पे, क्वालिटी के साथ"],
    },
  },
  {
    id: "sharma-ji-ka-beta",
    name: "Sharma ji ka beta",
    origin: "Everyday Indian parents",
    industries: ["education", "fitness", "personal-brand", "beauty"],
    keywords: ["sharma ji", "sharmaji", "sharma ji ka beta", "padosi ka beta", "parents comparison"],
    fit: ["marks", "result", "student", "gym", "fit", "skin", "glow", "coach"],
    captions: {
      en: ["Sharma ji ka beta did {item}. Now it's your turn", "Be the Sharma ji ka beta of your street"],
      hi: ["शर्मा जी के बेटे ने {item} कर लिया। अब तुम्हारी बारी", "अपनी गली के शर्मा जी के बेटे बनो"],
    },
  },
  {
    id: "all-is-well",
    name: "All is well",
    origin: "3 Idiots",
    industries: ["healthcare-dental", "healthcare-clinic", "healthcare-skin", "healthcare-physician", "education", "fitness"],
    keywords: ["all is well", "3 idiots", "rancho", "aal izz well", "three idiots", "chatur", "silencer"],
    fit: ["health", "care", "doctor", "treatment", "check", "clinic", "exam", "stress", "pain"],
    captions: {
      en: ["Dil pe haath rakh, bol: all is well. Then book your {item}", "Aal izz well, once you've sorted your {item}"],
      hi: ["दिल पे हाथ रख, बोल: ऑल इज़ वेल। फिर {item} बुक कर", "ऑल इज़ वेल, जब {item} हो जाए"],
    },
  },
  {
    id: "jaadu-ki-jhappi",
    name: "Jaadu ki jhappi",
    origin: "Munna Bhai M.B.B.S.",
    industries: ["healthcare-dental", "healthcare-clinic", "healthcare-skin", "healthcare-physician"],
    keywords: ["munna bhai", "jaadu ki jhappi", "circuit", "mbbs", "lage raho"],
    fit: ["patient", "doctor", "care", "kind", "clinic", "checkup"],
    captions: {
      en: ["Not every cure needs a jaadu ki jhappi. Some need {item}", "Kind words first, then {item}"],
      hi: ["हर इलाज में जादू की झप्पी नहीं चलती, कभी {item} भी चाहिए", "पहले प्यार से बात, फिर {item}"],
    },
  },
  {
    id: "dekh-raha-hai-binod",
    name: "Dekh raha hai Binod",
    origin: "Viral Hindi video line",
    industries: "any",
    keywords: ["binod", "dekh raha hai", "vinod", "dekh rha hai binod"],
    fit: ["new", "launch", "offer", "arrival", "deal"],
    captions: {
      en: ["Dekh raha hai Binod? Yeh {item} kitna sasta hai", "Binod is watching. {item} is back"],
      hi: ["देख रहा है बिनोद? ये {item} कितना सस्ता है", "बिनोद देख रहा है। {item} वापस आ गया"],
    },
  },
  {
    id: "kitne-aadmi-the",
    name: "Kitne aadmi the?",
    origin: "Sholay",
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
    industries: ["ecommerce", "real-estate", "restaurant", "beauty", "personal-brand"],
    keywords: ["mere paas maa hai", "mere paas", "deewar", "deewaar", "mere pass"],
    fit: ["own", "have", "collection", "stock", "home", "flat"],
    captions: {
      en: ["Unke paas gaadi hai, bungla hai. Mere paas {item} hai", "Mere paas {item} hai. Tumhare paas?"],
      hi: ["उनके पास गाड़ी है, बंगला है। मेरे पास {item} है", "मेरे पास {item} है। तुम्हारे पास?"],
    },
  },
  {
    id: "i-am-out",
    name: "I'm out / Deal",
    origin: "Shark Tank India",
    industries: ["finance", "ecommerce", "personal-brand", "education", "real-estate"],
    keywords: ["shark tank", "i'm out", "im out", "deal", "ashneer", "anupam", "peyush", "namita", "aman gupta"],
    fit: ["business", "startup", "price", "offer", "margin", "deal", "loan"],
    captions: {
      en: ["Shark: what's the price? Us: {item}. Shark: deal!", "Other prices: I'm out. Ours: deal"],
      hi: ["शार्क: दाम क्या है? हम: {item}। शार्क: डील!", "बाकी दाम: मैं आउट। हमारा: डील"],
    },
  },
  {
    id: "main-apni-favourite",
    name: "Main apni favourite hoon",
    origin: "Jab We Met",
    industries: ["beauty", "fitness", "personal-brand", "healthcare-skin"],
    keywords: ["main apni favourite", "jab we met", "geet", "apni favourite hoon"],
    fit: ["glow", "self", "care", "look", "skin", "hair", "gym", "style"],
    captions: {
      en: ["Main apni favourite hoon. {item} day, obviously", "Self care is {item}. Main apni favourite hoon"],
      hi: ["मैं अपनी फेवरेट हूँ। आज {item} का दिन", "सेल्फ़ केयर यानी {item}। मैं अपनी फेवरेट हूँ"],
    },
  },
  {
    id: "seventy-minutes",
    name: "Sattar minute",
    origin: "Chak De! India",
    industries: ["fitness", "education", "personal-brand"],
    keywords: ["sattar minute", "70 minute", "chak de", "kabir khan", "seventy minutes"],
    fit: ["train", "workout", "gym", "batch", "class", "practice", "coach"],
    captions: {
      en: ["Tumhare paas sattar minute hain. {item} shuru karo", "Sattar minute, {item}, no excuses"],
      hi: ["तुम्हारे पास सत्तर मिनट हैं। {item} शुरू करो", "सत्तर मिनट, {item}, कोई बहाना नहीं"],
    },
  },
  {
    id: "dhoni-finisher",
    name: "Finisher mode",
    origin: "Indian cricket",
    industries: ["fitness", "finance", "education", "ecommerce"],
    keywords: ["dhoni", "finisher", "helicopter shot", "thala", "msd", "kohli", "chase master"],
    fit: ["last", "deadline", "ends", "final", "goal", "target"],
    captions: {
      en: ["Last day for {item}? Finisher mode on", "Chase done. {item} sorted, Dhoni style"],
      hi: ["{item} का आख़िरी दिन? फ़िनिशर मोड ऑन", "चेज़ पूरा। {item} हो गया, धोनी स्टाइल"],
    },
  },
  {
    id: "simran-ja",
    name: "Ja Simran ja",
    origin: "Dilwale Dulhania Le Jayenge",
    industries: ["fitness", "beauty", "personal-brand", "restaurant", "real-estate"],
    keywords: ["ja simran", "ddlj", "dilwale dulhania", "simran", "palat", "raj"],
    fit: ["life", "treat", "weekend", "try", "enjoy"],
    captions: {
      en: ["Ja Simran, ja. Try the {item}, jee le apni zindagi", "Palat. If you looked back, {item} is yours"],
      hi: ["जा सिमरन जा, {item} चख ले, जी ले अपनी ज़िंदगी", "पलट। पलटी तो {item} तेरा"],
    },
  },
  {
    id: "chai-break",
    name: "Chai pe charcha",
    origin: "Everyday India",
    industries: "any",
    keywords: ["chai", "chai pe", "tea break", "cutting chai", "chai lover"],
    fit: ["tea", "chai", "morning", "break", "snack", "cafe"],
    captions: {
      en: ["Chai pe charcha: why {item} is worth it", "Chai ready. {item} ready. What else?"],
      hi: ["चाय पे चर्चा: {item} क्यों ज़रूरी है", "चाय तैयार। {item} तैयार। और क्या चाहिए?"],
    },
  },
  {
    id: "monday-mood",
    name: "Monday vs weekend",
    origin: "Office life in India",
    industries: "any",
    keywords: ["monday", "weekend", "friday", "salary", "month end", "payday", "emi", "office"],
    fit: ["weekend", "salary", "offer", "sale"],
    captions: {
      en: ["Salary day: aaj {item} pakka", "Month end: me. Salary day: me with {item}"],
      hi: ["सैलरी डे: आज {item} पक्का", "महीने का आख़िर: मैं। सैलरी डे: मैं और {item}"],
    },
  },
];

export function formatById(id: string): MemeFormat | undefined {
  return MEME_FORMATS.find((m) => m.id === id);
}
