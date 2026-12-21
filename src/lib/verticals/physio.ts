import type { VerticalPack } from "./types";

/**
 * Physiotherapy and rehabilitation clinics. Physiotherapists are allied health professionals
 * (NCAHP), not NMC registrants; Sitare still applies the clinic ruleset to every clinic type (see
 * `@/lib/compliance`), so nothing here promises recovery, offers discounts or shows patient results.
 */
export const PHYSIO: VerticalPack = {
  industry: "healthcare-physio",
  label: { en: "Physiotherapy clinic", hi: "फ़िज़ियोथेरेपी क्लिनिक" },
  specialties: [
    { en: "Back pain and slip disc", hi: "कमर दर्द और स्लिप डिस्क" },
    { en: "Neck pain and cervical", hi: "गर्दन दर्द और सर्वाइकल" },
    { en: "Knee and joint pain", hi: "घुटनों और जोड़ों का दर्द" },
    { en: "Frozen shoulder", hi: "फ़्रोज़न शोल्डर" },
    { en: "Sciatica", hi: "साइटिका" },
    { en: "Sports injuries", hi: "खेल में लगी चोट" },
    { en: "Recovery after surgery or fracture", hi: "सर्जरी या फ़्रैक्चर के बाद रिकवरी" },
    { en: "Stroke and paralysis rehabilitation", hi: "स्ट्रोक और लकवे के बाद पुनर्वास" },
    { en: "Posture problems", hi: "पोस्चर की समस्याएँ" },
    { en: "Children's physiotherapy", hi: "बच्चों की फ़िज़ियोथेरेपी" },
  ],
  services: [
    { en: "Physiotherapy assessment", hi: "फ़िज़ियोथेरेपी जाँच" },
    { en: "Exercise therapy", hi: "व्यायाम थेरेपी" },
    { en: "Manual therapy", hi: "मैनुअल थेरेपी" },
    { en: "Electrotherapy", hi: "इलेक्ट्रोथेरेपी" },
    { en: "Dry needling", hi: "ड्राई नीडलिंग" },
    { en: "Cupping therapy", hi: "कपिंग थेरेपी" },
    { en: "Knee and ACL rehabilitation", hi: "घुटने और एसीएल का पुनर्वास" },
    { en: "Neuro rehabilitation", hi: "न्यूरो पुनर्वास" },
    { en: "Home visits", hi: "घर पर विज़िट" },
  ],
  audiences: [
    { en: "Office workers who sit for long hours", hi: "लंबे समय तक बैठकर काम करने वाले लोग" },
    { en: "Students and young athletes", hi: "छात्र और युवा खिलाड़ी" },
    { en: "Senior citizens", hi: "बुज़ुर्ग" },
    { en: "People recovering from surgery", hi: "सर्जरी के बाद ठीक हो रहे लोग" },
    { en: "Women", hi: "महिलाएँ" },
    { en: "Families caring for a stroke patient", hi: "स्ट्रोक के मरीज़ की देखभाल करने वाले परिवार" },
  ],
  goals: [
    { en: "Teach people simple exercises and good posture", hi: "लोगों को आसान व्यायाम और सही पोस्चर सिखाना" },
    { en: "Be known in my area", hi: "अपने इलाके में पहचान बनाना" },
    { en: "Share clinic timings and information", hi: "क्लिनिक का समय और जानकारी बताना" },
    { en: "Help patients keep up with their sessions", hi: "मरीज़ों को उनके सेशन नियमित रखने में मदद करना" },
  ],
  photoChecklist: [
    { key: "clinic-front", label: { en: "Clinic front or signboard", hi: "क्लिनिक का बाहरी हिस्सा या साइनबोर्ड" } },
    { key: "therapy-area", label: { en: "Therapy and exercise area", hi: "थेरेपी और व्यायाम की जगह" } },
    { key: "equipment", label: { en: "Equipment (no patients in the photo)", hi: "उपकरण (फ़ोटो में कोई मरीज़ न हो)" } },
    { key: "doctor-demo", label: { en: "The physiotherapist showing an exercise", hi: "व्यायाम दिखाते हुए फ़िज़ियोथेरेपिस्ट" } },
    { key: "logo", label: { en: "Logo", hi: "लोगो" } },
  ],
  postTypes: [
    { id: "exercise", label: { en: "Simple exercise", hi: "आसान व्यायाम" }, starter: { en: "A simple exercise for ", hi: "इसके लिए एक आसान व्यायाम: " }, hint: { en: "Show one safe exercise people can try at home.", hi: "एक सुरक्षित व्यायाम दिखाएँ जो लोग घर पर कर सकें।" } },
    { id: "posture_tip", label: { en: "Posture tip", hi: "पोस्चर की टिप" }, starter: { en: "A posture tip for ", hi: "पोस्चर की एक टिप: " }, hint: { en: "How to sit, stand, lift or sleep with less strain.", hi: "कम ज़ोर डालकर कैसे बैठें, खड़े हों, उठाएँ या सोएँ।" } },
    { id: "myth_fact", label: { en: "Myth vs fact", hi: "मिथक बनाम सच" }, starter: { en: "Myth vs fact: ", hi: "मिथक बनाम सच: " }, hint: { en: "Clear up a common misunderstanding about pain or rest.", hi: "दर्द या आराम के बारे में आम गलतफ़हमी दूर करें।" } },
    { id: "faq", label: { en: "Common question", hi: "आम सवाल" }, starter: { en: "People often ask: ", hi: "लोग अक्सर पूछते हैं: " }, hint: { en: "Answer a question patients ask you.", hi: "मरीज़ों के सवाल का जवाब दें।" } },
    { id: "when_to_see", label: { en: "When to see a physio", hi: "फ़िज़ियो से कब मिलें" }, starter: { en: "Signs it is time to see a physiotherapist for ", hi: "इन संकेतों पर फ़िज़ियोथेरेपिस्ट से मिलें: " }, hint: { en: "Warning signs people should not ignore.", hi: "ऐसे संकेत जिन्हें नज़रअंदाज़ नहीं करना चाहिए।" } },
    { id: "greeting", label: { en: "Festival or day greeting", hi: "त्योहार या दिवस की शुभकामना" }, starter: { en: "Greetings for ", hi: "शुभकामनाएँ: " }, hint: { en: "A warm wish, without promotion.", hi: "बिना प्रचार के एक आत्मीय संदेश।" } },
    { id: "clinic_notice", label: { en: "Clinic notice", hi: "क्लिनिक की सूचना" }, starter: { en: "Notice: ", hi: "सूचना: " }, hint: { en: "Timings, holidays, a new address or temporary closure.", hi: "समय, छुट्टी, नया पता या अस्थायी बंदी।" } },
  ],
  hiddenCategories: ["promotional", "testimonial", "before-after"],
  defaultPlatforms: ["instagram", "youtube"],
  seasonal: [
    { id: "winter-joints", months: [12, 1, 2], topic: { en: "Joint stiffness and knee pain in winter", hi: "सर्दियों में जोड़ों की जकड़न और घुटनों का दर्द" } },
    { id: "exam-posture", months: [2, 3], topic: { en: "Neck and back pain from long study hours during exams", hi: "परीक्षा के दिनों में लंबी पढ़ाई से गर्दन और कमर दर्द" } },
    { id: "summer-sports", months: [4, 5, 6], topic: { en: "Avoiding sports injuries in the summer holidays", hi: "गर्मी की छुट्टियों में खेल की चोटों से बचाव" } },
    { id: "monsoon-falls", months: [7, 8, 9], topic: { en: "Slips and falls in the rains: protecting knees and back", hi: "बारिश में फिसलने से बचें: घुटनों और कमर की सुरक्षा" } },
    { id: "festival-cleaning", months: [10, 11], topic: { en: "Lifting safely during festival cleaning", hi: "त्योहार की सफ़ाई में सामान सुरक्षित तरीके से उठाएँ" } },
    { id: "physio-day", months: [9], date: "09-08", topic: { en: "World Physiotherapy Day greeting", hi: "विश्व फ़िज़ियोथेरेपी दिवस की शुभकामनाएँ" } },
    { id: "arthritis-day", months: [10], date: "10-12", topic: { en: "World Arthritis Day: keeping joints moving", hi: "विश्व गठिया दिवस: जोड़ों को चलता-फिरता रखें" } },
    { id: "spine-day", months: [10], date: "10-16", topic: { en: "World Spine Day: everyday habits for a healthy back", hi: "विश्व रीढ़ दिवस: स्वस्थ कमर के लिए रोज़ की आदतें" } },
  ],
  defaultTheme: "light",
  defaultColor: "#15803d",
  honorific: true,
  vocabulary: {
    ideas: { en: "What to post", hi: "क्या पोस्ट करें" },
    assets: { en: "Business photos", hi: "बिज़नेस की फ़ोटो" },
    settings: { en: "Settings", hi: "सेटिंग्स" },
    customers: { en: "Patients", hi: "मरीज़" },
  },
};
