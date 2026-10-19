import type { Industry } from "@/lib/types";
import { INDUSTRIES } from "@/lib/types";
import type { VerticalPack } from "./types";

/** The pack for industries without their own yet: no suggestions, every post type, nothing hidden. */
export function genericPack(industry: Industry): VerticalPack {
  const label = INDUSTRIES.find((i) => i.value === industry)?.label ?? industry;
  return {
    industry,
    label: { en: label, hi: label },
    specialties: [],
    services: [],
    audiences: [],
    goals: [
      { en: "Get more customers", hi: "ज़्यादा ग्राहक पाना" },
      { en: "Be known in my area", hi: "अपने इलाके में पहचान बनाना" },
      { en: "Stay in touch with existing customers", hi: "मौजूदा ग्राहकों से जुड़े रहना" },
      { en: "Announce offers and new things", hi: "ऑफ़र और नई चीज़ों की जानकारी देना" },
    ],
    photoChecklist: [
      { key: "storefront", label: { en: "Shop or office front", hi: "दुकान या ऑफ़िस का बाहरी हिस्सा" } },
      { key: "inside", label: { en: "Inside your place", hi: "अंदर का हिस्सा" } },
      { key: "team", label: { en: "Your team", hi: "आपकी टीम" } },
      { key: "work", label: { en: "Your work or products", hi: "आपका काम या उत्पाद" } },
      { key: "logo", label: { en: "Logo", hi: "लोगो" } },
    ],
    postTypes: [
      { id: "tip", label: { en: "Useful tip", hi: "काम की सलाह" }, starter: { en: "A useful tip about ", hi: "एक काम की सलाह: " }, hint: { en: "Helpful advice for your customers.", hi: "आपके ग्राहकों के लिए उपयोगी सलाह।" } },
      // Clinics may not advertise offers (see complianceDefaults); they answer a common question instead.
      ...(industry.startsWith("healthcare")
        ? [{ id: "faq", label: { en: "Common question", hi: "आम सवाल" }, starter: { en: "People often ask: ", hi: "लोग अक्सर पूछते हैं: " }, hint: { en: "Answer a question patients ask you.", hi: "मरीज़ों के सवाल का जवाब दें।" } }]
        : [{ id: "offer", label: { en: "Offer", hi: "ऑफ़र" }, starter: { en: "Offer: ", hi: "ऑफ़र: " }, hint: { en: "Tell people about a deal or a new thing.", hi: "किसी डील या नई चीज़ के बारे में बताएँ।" } }]),
      { id: "greeting", label: { en: "Festival greeting", hi: "त्योहार की शुभकामना" }, starter: { en: "Greetings for ", hi: "शुभकामनाएँ: " }, hint: { en: "A warm wish for a festival or day.", hi: "त्योहार या दिवस की शुभकामना।" } },
      { id: "notice", label: { en: "Notice", hi: "सूचना" }, starter: { en: "Notice: ", hi: "सूचना: " }, hint: { en: "Timings, holidays or a change of address.", hi: "समय, छुट्टी या पते में बदलाव।" } },
    ],
    // Clinics of every kind are under advertising rules (see complianceDefaults).
    hiddenCategories: industry.startsWith("healthcare") ? ["promotional", "testimonial", "before-after"] : [],
    defaultPlatforms: ["instagram", "facebook"],
    seasonal: [],
    // Clinics of every kind start light and calm; other businesses keep the app's dark default.
    defaultTheme: industry.startsWith("healthcare") ? "light" : "dark",
    defaultColor: industry.startsWith("healthcare") ? "#0f766e" : null,
    honorific: industry.startsWith("healthcare"),
    vocabulary: industry.startsWith("healthcare")
      ? {
          ideas: { en: "What to post", hi: "क्या पोस्ट करें" },
          assets: { en: "Clinic photos", hi: "क्लिनिक की फ़ोटो" },
          settings: { en: "Clinic profile", hi: "क्लिनिक प्रोफ़ाइल" },
          customers: { en: "Patients", hi: "मरीज़" },
          stock: { en: "Pharmacy Stock", hi: "दवा का स्टॉक" },
        }
      : {
          ideas: { en: "What to post", hi: "क्या पोस्ट करें" },
          assets: { en: "Photos & logo", hi: "फ़ोटो और लोगो" },
          settings: { en: "Business profile", hi: "बिज़नेस प्रोफ़ाइल" },
        },
  };
}
