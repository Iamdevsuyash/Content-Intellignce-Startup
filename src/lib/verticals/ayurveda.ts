import type { VerticalPack } from "./types";

/**
 * Ayurveda clinics and Panchakarma centres. Regulated by the National Commission for Indian System
 * of Medicine; Sitare applies the `ayush-india` ruleset (see `@/lib/compliance`). The suggestions
 * lean on daily and seasonal routine (dinacharya, ritucharya) and stay away from conditions in the
 * Drugs and Magic Remedies Act's schedule, and from "detox" or cure claims.
 */
export const AYURVEDA: VerticalPack = {
  industry: "healthcare-ayurveda",
  label: { en: "Ayurveda clinic", hi: "आयुर्वेद क्लिनिक" },
  specialties: [
    { en: "Digestion and acidity", hi: "पाचन और एसिडिटी" },
    { en: "Joint and back pain", hi: "जोड़ों और कमर का दर्द" },
    { en: "Skin and hair care", hi: "त्वचा और बालों की देखभाल" },
    { en: "Stress and sleep", hi: "तनाव और नींद" },
    { en: "Women's health", hi: "महिलाओं का स्वास्थ्य" },
    { en: "Daily routine and diet", hi: "दिनचर्या और आहार" },
    { en: "Seasonal routine", hi: "ऋतुचर्या" },
    { en: "Panchakarma", hi: "पंचकर्म" },
  ],
  services: [
    { en: "Ayurvedic consultation", hi: "आयुर्वेदिक परामर्श" },
    { en: "Pulse examination", hi: "नाड़ी परीक्षा" },
    { en: "Panchakarma therapies", hi: "पंचकर्म थेरेपी" },
    { en: "Abhyanga (oil massage)", hi: "अभ्यंग (तेल मालिश)" },
    { en: "Shirodhara", hi: "शिरोधारा" },
    { en: "Diet and lifestyle guidance", hi: "आहार और जीवनशैली की सलाह" },
    { en: "Clinic dispensary", hi: "क्लिनिक की डिस्पेंसरी" },
  ],
  audiences: [
    { en: "Working professionals", hi: "नौकरीपेशा लोग" },
    { en: "Women", hi: "महिलाएँ" },
    { en: "Senior citizens", hi: "बुज़ुर्ग" },
    { en: "Families in the neighbourhood", hi: "आस-पड़ोस के परिवार" },
    { en: "People interested in natural living", hi: "प्राकृतिक जीवनशैली में रुचि रखने वाले लोग" },
  ],
  goals: [
    { en: "Teach daily and seasonal routines", hi: "दिनचर्या और ऋतुचर्या सिखाना" },
    { en: "Be known in my area", hi: "अपने इलाके में पहचान बनाना" },
    { en: "Explain what our therapies involve", hi: "हमारी थेरेपी में क्या होता है, यह समझाना" },
    { en: "Share clinic timings and information", hi: "क्लिनिक का समय और जानकारी बताना" },
  ],
  photoChecklist: [
    { key: "clinic-front", label: { en: "Clinic front or signboard", hi: "क्लिनिक का बाहरी हिस्सा या साइनबोर्ड" } },
    { key: "therapy-room", label: { en: "Therapy room (empty, no patients)", hi: "थेरेपी रूम (खाली, कोई मरीज़ न हो)" } },
    { key: "herbs", label: { en: "Herbs, oils and preparation area", hi: "जड़ी-बूटियाँ, तेल और तैयारी की जगह" } },
    { key: "doctor", label: { en: "The vaidya at the desk", hi: "अपनी डेस्क पर वैद्य" } },
    { key: "logo", label: { en: "Logo", hi: "लोगो" } },
  ],
  postTypes: [
    { id: "routine_tip", label: { en: "Daily routine tip", hi: "दिनचर्या की टिप" }, starter: { en: "A simple daily habit: ", hi: "रोज़ की एक आसान आदत: " }, hint: { en: "A morning, meal or sleep habit people can start today.", hi: "सुबह, खाने या नींद की आदत जो लोग आज से शुरू कर सकें।" } },
    { id: "seasonal_routine", label: { en: "Seasonal routine", hi: "ऋतुचर्या" }, starter: { en: "Eating and living well this season: ", hi: "इस मौसम में खान-पान और रहन-सहन: " }, hint: { en: "What to eat and how to live in the current season.", hi: "इस मौसम में क्या खाएँ और कैसे रहें।" } },
    { id: "therapy_explainer", label: { en: "What a therapy involves", hi: "थेरेपी में क्या होता है" }, starter: { en: "What happens during ", hi: "इस थेरेपी में क्या होता है: " }, hint: { en: "Explain a therapy step by step, without promising results.", hi: "किसी थेरेपी को कदम-दर-कदम समझाएँ, नतीजों का वादा किए बिना।" } },
    { id: "myth_fact", label: { en: "Myth vs fact", hi: "मिथक बनाम सच" }, starter: { en: "Myth vs fact: ", hi: "मिथक बनाम सच: " }, hint: { en: "Clear up a common misunderstanding about Ayurveda.", hi: "आयुर्वेद के बारे में आम गलतफ़हमी दूर करें।" } },
    { id: "faq", label: { en: "Common question", hi: "आम सवाल" }, starter: { en: "People often ask: ", hi: "लोग अक्सर पूछते हैं: " }, hint: { en: "Answer a question patients ask you.", hi: "मरीज़ों के सवाल का जवाब दें।" } },
    { id: "greeting", label: { en: "Festival or day greeting", hi: "त्योहार या दिवस की शुभकामना" }, starter: { en: "Greetings for ", hi: "शुभकामनाएँ: " }, hint: { en: "A warm wish, without promotion.", hi: "बिना प्रचार के एक आत्मीय संदेश।" } },
    { id: "clinic_notice", label: { en: "Clinic notice", hi: "क्लिनिक की सूचना" }, starter: { en: "Notice: ", hi: "सूचना: " }, hint: { en: "Timings, holidays, a new address or temporary closure.", hi: "समय, छुट्टी, नया पता या अस्थायी बंदी।" } },
  ],
  hiddenCategories: ["promotional", "testimonial", "before-after"],
  defaultPlatforms: ["instagram", "facebook"],
  seasonal: [
    { id: "winter-routine", months: [12, 1, 2], topic: { en: "Winter routine: warm food, oil massage and staying active", hi: "सर्दियों की दिनचर्या: गर्म भोजन, तेल मालिश और सक्रिय रहना" } },
    { id: "spring-routine", months: [3, 4], topic: { en: "Spring routine: lighter meals as the season changes", hi: "वसंत की दिनचर्या: मौसम बदलने पर हल्का भोजन" } },
    { id: "summer-routine", months: [5, 6], topic: { en: "Summer routine: cooling foods and staying hydrated", hi: "गर्मियों की दिनचर्या: ठंडक देने वाला भोजन और पानी" } },
    { id: "monsoon-routine", months: [7, 8], topic: { en: "Monsoon routine: easy-to-digest food in the rains", hi: "बारिश की दिनचर्या: आसानी से पचने वाला भोजन" } },
    { id: "autumn-routine", months: [9, 10, 11], topic: { en: "Autumn routine: eating for the change after the rains", hi: "शरद ऋतु की दिनचर्या: बारिश के बाद का खान-पान" } },
    { id: "yoga-day", months: [6], date: "06-21", topic: { en: "International Day of Yoga greeting", hi: "अंतरराष्ट्रीय योग दिवस की शुभकामनाएँ" } },
    { id: "ayurveda-day", months: [9], date: "09-23", topic: { en: "Ayurveda Day greeting", hi: "आयुर्वेद दिवस की शुभकामनाएँ" } },
  ],
  defaultTheme: "light",
  defaultColor: "#a16207",
  honorific: true,
  vocabulary: {
    ideas: { en: "What to post", hi: "क्या पोस्ट करें" },
    assets: { en: "Business photos", hi: "बिज़नेस की फ़ोटो" },
    settings: { en: "Settings", hi: "सेटिंग्स" },
    customers: { en: "Patients", hi: "मरीज़" },
    stock: { en: "Medicine stock", hi: "दवा का स्टॉक" },
  },
};
