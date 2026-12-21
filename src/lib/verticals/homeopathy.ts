import type { VerticalPack } from "./types";

/**
 * Homeopathy clinics. Regulated by the National Commission for Homoeopathy; Sitare applies the
 * `ayush-india` ruleset (see `@/lib/compliance`). The suggestions stay away from conditions in the
 * Drugs and Magic Remedies Act's schedule (kidney stones, piles, infertility and others), which
 * clinics nearby often advertise but may not claim to treat in an advertisement.
 */
export const HOMEOPATHY: VerticalPack = {
  industry: "healthcare-homeopathy",
  label: { en: "Homeopathy clinic", hi: "होम्योपैथी क्लिनिक" },
  specialties: [
    { en: "Skin problems and rashes", hi: "त्वचा की समस्याएँ और रैश" },
    { en: "Hair fall", hi: "बालों का झड़ना" },
    { en: "Allergies and frequent colds", hi: "एलर्जी और बार-बार ज़ुकाम" },
    { en: "Acidity and digestion", hi: "एसिडिटी और पाचन" },
    { en: "Headaches and migraine", hi: "सिरदर्द और माइग्रेन" },
    { en: "Women's health", hi: "महिलाओं का स्वास्थ्य" },
    { en: "Children who fall ill often", hi: "बार-बार बीमार पड़ने वाले बच्चे" },
    { en: "Joint pain", hi: "जोड़ों का दर्द" },
    { en: "Stress and sleep", hi: "तनाव और नींद" },
    { en: "Long-term conditions", hi: "लंबे समय से चली आ रही समस्याएँ" },
  ],
  services: [
    { en: "Homeopathic consultation", hi: "होम्योपैथिक परामर्श" },
    { en: "Detailed case history", hi: "विस्तार से केस हिस्ट्री" },
    { en: "Follow-up visits", hi: "फ़ॉलो-अप विज़िट" },
    { en: "Consultation for children", hi: "बच्चों के लिए परामर्श" },
    { en: "Phone or video follow-up", hi: "फ़ोन या वीडियो पर फ़ॉलो-अप" },
    { en: "Clinic dispensary", hi: "क्लिनिक की डिस्पेंसरी" },
  ],
  audiences: [
    { en: "Families in the neighbourhood", hi: "आस-पड़ोस के परिवार" },
    { en: "Parents of young children", hi: "छोटे बच्चों के माता-पिता" },
    { en: "Women", hi: "महिलाएँ" },
    { en: "Working professionals", hi: "नौकरीपेशा लोग" },
    { en: "Senior citizens", hi: "बुज़ुर्ग" },
    { en: "College students", hi: "कॉलेज के छात्र" },
  ],
  goals: [
    { en: "Explain how homeopathy consultations work", hi: "बताना कि होम्योपैथिक परामर्श कैसे होता है" },
    { en: "Be known in my area", hi: "अपने इलाके में पहचान बनाना" },
    { en: "Share clinic timings and information", hi: "क्लिनिक का समय और जानकारी बताना" },
    { en: "Help patients keep up with follow-ups", hi: "मरीज़ों को फ़ॉलो-अप नियमित रखने में मदद करना" },
  ],
  photoChecklist: [
    { key: "clinic-front", label: { en: "Clinic front or signboard", hi: "क्लिनिक का बाहरी हिस्सा या साइनबोर्ड" } },
    { key: "consultation-room", label: { en: "Consultation room", hi: "कंसल्टेशन रूम" } },
    { key: "dispensary", label: { en: "Dispensary shelves (no medicine names or claims in view)", hi: "डिस्पेंसरी की अलमारियाँ (दवा के नाम या दावे न दिखें)" } },
    { key: "doctor", label: { en: "The doctor at the desk", hi: "अपनी डेस्क पर डॉक्टर" } },
    { key: "logo", label: { en: "Logo", hi: "लोगो" } },
  ],
  postTypes: [
    { id: "health_tip", label: { en: "Everyday health tip", hi: "रोज़ की सेहत की टिप" }, starter: { en: "A simple habit for ", hi: "इसके लिए एक आसान आदत: " }, hint: { en: "Diet, sleep or routine advice people can use today.", hi: "खान-पान, नींद या दिनचर्या की सलाह जो लोग आज अपना सकें।" } },
    { id: "how_it_works", label: { en: "How a consultation works", hi: "परामर्श कैसे होता है" }, starter: { en: "What happens at a homeopathy consultation: ", hi: "होम्योपैथिक परामर्श में क्या होता है: " }, hint: { en: "Explain the first visit and the follow-ups, without promising results.", hi: "पहली विज़िट और फ़ॉलो-अप समझाएँ, नतीजों का वादा किए बिना।" } },
    { id: "myth_fact", label: { en: "Myth vs fact", hi: "मिथक बनाम सच" }, starter: { en: "Myth vs fact: ", hi: "मिथक बनाम सच: " }, hint: { en: "Clear up a common misunderstanding about homeopathy.", hi: "होम्योपैथी के बारे में आम गलतफ़हमी दूर करें।" } },
    { id: "faq", label: { en: "Common question", hi: "आम सवाल" }, starter: { en: "People often ask: ", hi: "लोग अक्सर पूछते हैं: " }, hint: { en: "Answer a question patients ask you.", hi: "मरीज़ों के सवाल का जवाब दें।" } },
    { id: "seasonal", label: { en: "Seasonal advice", hi: "मौसम की सलाह" }, starter: { en: "Staying well this season: ", hi: "इस मौसम में सेहतमंद रहें: " }, hint: { en: "Care that fits the weather right now.", hi: "मौसम के हिसाब से देखभाल।" } },
    { id: "greeting", label: { en: "Festival or day greeting", hi: "त्योहार या दिवस की शुभकामना" }, starter: { en: "Greetings for ", hi: "शुभकामनाएँ: " }, hint: { en: "A warm wish, without promotion.", hi: "बिना प्रचार के एक आत्मीय संदेश।" } },
    { id: "clinic_notice", label: { en: "Clinic notice", hi: "क्लिनिक की सूचना" }, starter: { en: "Notice: ", hi: "सूचना: " }, hint: { en: "Timings, holidays, a new address or temporary closure.", hi: "समय, छुट्टी, नया पता या अस्थायी बंदी।" } },
  ],
  hiddenCategories: ["promotional", "testimonial", "before-after"],
  defaultPlatforms: ["instagram", "facebook"],
  seasonal: [
    { id: "winter-colds", months: [12, 1, 2], topic: { en: "Colds, coughs and dry skin in winter", hi: "सर्दियों में ज़ुकाम, खाँसी और रूखी त्वचा" } },
    { id: "spring-allergies", months: [2, 3, 4], topic: { en: "Sneezing and pollen allergies as the season changes", hi: "मौसम बदलते समय छींक और पराग की एलर्जी" } },
    { id: "summer-heat", months: [4, 5, 6], topic: { en: "Heat, dehydration and stomach upsets in summer", hi: "गर्मियों में लू, पानी की कमी और पेट की गड़बड़ी" } },
    { id: "monsoon-digestion", months: [7, 8, 9], topic: { en: "Digestion and skin care in the rains", hi: "बारिश में पाचन और त्वचा की देखभाल" } },
    { id: "pollution-season", months: [10, 11], topic: { en: "Breathing and eye irritation when the air gets polluted", hi: "प्रदूषण बढ़ने पर साँस और आँखों में जलन" } },
    { id: "homoeopathy-day", months: [4], date: "04-10", topic: { en: "World Homoeopathy Day greeting", hi: "विश्व होम्योपैथी दिवस की शुभकामनाएँ" } },
    { id: "doctors-day", months: [7], date: "07-01", topic: { en: "National Doctors' Day greeting", hi: "राष्ट्रीय चिकित्सक दिवस की शुभकामनाएँ" } },
  ],
  defaultTheme: "light",
  defaultColor: "#4d7c0f",
  honorific: true,
  vocabulary: {
    ideas: { en: "What to post", hi: "क्या पोस्ट करें" },
    assets: { en: "Business photos", hi: "बिज़नेस की फ़ोटो" },
    settings: { en: "Settings", hi: "सेटिंग्स" },
    customers: { en: "Patients", hi: "मरीज़" },
    stock: { en: "Medicine stock", hi: "दवा का स्टॉक" },
  },
};
