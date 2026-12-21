import type { VerticalPack } from "./types";

/**
 * Dental clinics and implant centres. Regulated by the Dental Council of India; Sitare applies the
 * NMC-based clinic ruleset to every clinic type (see `@/lib/compliance`), so nothing here promises
 * painless treatment, offers discounts or shows before-and-after results.
 */
export const DENTAL: VerticalPack = {
  industry: "healthcare-dental",
  label: { en: "Dental clinic", hi: "डेंटल क्लिनिक" },
  specialties: [
    { en: "Tooth decay and cavities", hi: "दाँतों में सड़न और कैविटी" },
    { en: "Root canal treatment", hi: "रूट कैनाल ट्रीटमेंट" },
    { en: "Gum problems and bleeding gums", hi: "मसूड़ों की समस्या और खून आना" },
    { en: "Tooth sensitivity", hi: "दाँतों में झनझनाहट" },
    { en: "Missing teeth and implants", hi: "टूटे या गायब दाँत और इम्प्लांट" },
    { en: "Braces and aligners", hi: "ब्रेसेज़ और अलाइनर" },
    { en: "Children's dental care", hi: "बच्चों के दाँतों की देखभाल" },
    { en: "Cosmetic dentistry", hi: "कॉस्मेटिक डेंटिस्ट्री" },
    { en: "Wisdom teeth", hi: "अक्ल दाढ़" },
    { en: "Bad breath", hi: "मुँह से बदबू" },
  ],
  services: [
    { en: "Dental check-up", hi: "दाँतों की जाँच" },
    { en: "Teeth cleaning and scaling", hi: "दाँतों की सफ़ाई और स्केलिंग" },
    { en: "Fillings", hi: "फ़िलिंग" },
    { en: "Root canal treatment", hi: "रूट कैनाल ट्रीटमेंट" },
    { en: "Tooth extraction", hi: "दाँत निकालना" },
    { en: "Crowns and bridges", hi: "कैप और ब्रिज" },
    { en: "Dental implants", hi: "डेंटल इम्प्लांट" },
    { en: "Braces and clear aligners", hi: "ब्रेसेज़ और क्लियर अलाइनर" },
    { en: "Veneers and teeth whitening", hi: "विनियर और दाँतों को सफ़ेद करना" },
    { en: "Dentures", hi: "नकली दाँत (डेंचर)" },
  ],
  audiences: [
    { en: "Parents of young children", hi: "छोटे बच्चों के माता-पिता" },
    { en: "College students", hi: "कॉलेज के छात्र" },
    { en: "Working professionals", hi: "नौकरीपेशा लोग" },
    { en: "Families in the neighbourhood", hi: "आस-पड़ोस के परिवार" },
    { en: "Senior citizens", hi: "बुज़ुर्ग" },
    { en: "People getting married soon", hi: "जिनकी जल्द शादी होने वाली है" },
  ],
  goals: [
    { en: "Educate people about dental care", hi: "लोगों को दाँतों की देखभाल के बारे में जागरूक करना" },
    { en: "Be known in my area", hi: "अपने इलाके में पहचान बनाना" },
    { en: "Share clinic timings and information", hi: "क्लिनिक का समय और जानकारी बताना" },
    { en: "Remind patients about regular check-ups", hi: "मरीज़ों को नियमित जाँच की याद दिलाना" },
  ],
  photoChecklist: [
    { key: "clinic-front", label: { en: "Clinic front or signboard", hi: "क्लिनिक का बाहरी हिस्सा या साइनबोर्ड" } },
    { key: "dental-chair", label: { en: "Dental chair and treatment room", hi: "डेंटल चेयर और ट्रीटमेंट रूम" } },
    { key: "reception", label: { en: "Reception or waiting area", hi: "रिसेप्शन या वेटिंग एरिया" } },
    { key: "sterilisation", label: { en: "Sterilisation area and equipment (no patients in the photo)", hi: "स्टरलाइज़ेशन की जगह और उपकरण (फ़ोटो में कोई मरीज़ न हो)" } },
    { key: "doctor", label: { en: "The dentist at work", hi: "काम करते हुए डेंटिस्ट" } },
    { key: "logo", label: { en: "Logo", hi: "लोगो" } },
  ],
  postTypes: [
    { id: "dental_tip", label: { en: "Dental care tip", hi: "दाँतों की देखभाल की टिप" }, starter: { en: "A simple tip about ", hi: "एक आसान टिप: " }, hint: { en: "Useful advice people can use today.", hi: "ऐसी सलाह जो लोग आज ही अपना सकें।" } },
    { id: "myth_fact", label: { en: "Myth vs fact", hi: "मिथक बनाम सच" }, starter: { en: "Myth vs fact: ", hi: "मिथक बनाम सच: " }, hint: { en: "Clear up a common misunderstanding about teeth.", hi: "दाँतों के बारे में आम गलतफ़हमी दूर करें।" } },
    { id: "treatment_explainer", label: { en: "What happens in a treatment", hi: "इलाज में क्या होता है" }, starter: { en: "What actually happens during ", hi: "इस इलाज में असल में क्या होता है: " }, hint: { en: "Explain a procedure step by step so people know what to expect.", hi: "किसी प्रक्रिया को कदम-दर-कदम समझाएँ ताकि लोग जानें कि क्या होगा।" } },
    { id: "faq", label: { en: "Common question", hi: "आम सवाल" }, starter: { en: "People often ask: ", hi: "लोग अक्सर पूछते हैं: " }, hint: { en: "Answer a question patients ask you.", hi: "मरीज़ों के सवाल का जवाब दें।" } },
    { id: "kids_dental", label: { en: "Children's teeth", hi: "बच्चों के दाँत" }, starter: { en: "For parents: ", hi: "माता-पिता के लिए: " }, hint: { en: "Advice for parents about their child's teeth.", hi: "बच्चों के दाँतों के बारे में माता-पिता के लिए सलाह।" } },
    { id: "greeting", label: { en: "Festival or day greeting", hi: "त्योहार या दिवस की शुभकामना" }, starter: { en: "Greetings for ", hi: "शुभकामनाएँ: " }, hint: { en: "A warm wish, without promotion.", hi: "बिना प्रचार के एक आत्मीय संदेश।" } },
    { id: "clinic_notice", label: { en: "Clinic notice", hi: "क्लिनिक की सूचना" }, starter: { en: "Notice: ", hi: "सूचना: " }, hint: { en: "Timings, holidays, a new address or temporary closure.", hi: "समय, छुट्टी, नया पता या अस्थायी बंदी।" } },
  ],
  hiddenCategories: ["promotional", "testimonial", "before-after"],
  defaultPlatforms: ["instagram", "facebook"],
  seasonal: [
    { id: "winter-sensitivity", months: [12, 1, 2], topic: { en: "Why teeth feel sensitive in winter", hi: "सर्दियों में दाँतों में झनझनाहट क्यों होती है" } },
    { id: "summer-cold-drinks", months: [4, 5, 6], topic: { en: "Cold drinks, ice cream and sensitive teeth in summer", hi: "गर्मियों में ठंडी चीज़ें और दाँतों की झनझनाहट" } },
    { id: "school-holidays", months: [5, 6], topic: { en: "A dental check-up for children during school holidays", hi: "स्कूल की छुट्टियों में बच्चों के दाँतों की जाँच" } },
    { id: "festival-sweets", months: [10, 11], topic: { en: "Caring for teeth during the festival sweets season", hi: "त्योहारों में मिठाई के बीच दाँतों की देखभाल" } },
    { id: "wedding-season", months: [11, 12, 1, 2], topic: { en: "Dental care to plan before a wedding", hi: "शादी से पहले दाँतों की देखभाल की तैयारी" } },
    { id: "dentists-day", months: [3], date: "03-06", topic: { en: "National Dentist's Day greeting", hi: "राष्ट्रीय दंत चिकित्सक दिवस की शुभकामनाएँ" } },
    { id: "oral-health-day", months: [3], date: "03-20", topic: { en: "World Oral Health Day: habits for healthy teeth", hi: "विश्व मुख स्वास्थ्य दिवस: स्वस्थ दाँतों की आदतें" } },
    { id: "doctors-day", months: [7], date: "07-01", topic: { en: "National Doctors' Day greeting", hi: "राष्ट्रीय चिकित्सक दिवस की शुभकामनाएँ" } },
  ],
  defaultTheme: "light",
  defaultColor: "#0369a1",
  honorific: true,
  vocabulary: {
    ideas: { en: "What to post", hi: "क्या पोस्ट करें" },
    assets: { en: "Business photos", hi: "बिज़नेस की फ़ोटो" },
    settings: { en: "Settings", hi: "सेटिंग्स" },
    customers: { en: "Patients", hi: "मरीज़" },
    stock: { en: "Clinic stock", hi: "क्लिनिक का स्टॉक" },
  },
};
