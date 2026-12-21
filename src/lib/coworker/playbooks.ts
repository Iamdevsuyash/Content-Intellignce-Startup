/**
 * Curated industry playbooks for small Indian businesses — the co-worker's offline knowledge.
 * The LLM refines these with the business profile and (when configured) fresh web results;
 * without a model the brief is built from them directly. Keep entries practical and free of
 * medical or financial claims; they are suggestions for the business owner, not for customers.
 */
import type { Industry } from "@/lib/types";

export interface PlaybookTrend {
  title: string;
  why: string;
  action: string;
  horizon: "now" | "next-3-months" | "seasonal";
}

export interface PlaybookProduct {
  name: string;
  category: string;
  why: string;
}

export interface PlaybookMove {
  area: string;
  action: string;
  priority: "high" | "medium" | "low";
}

export interface Playbook {
  trends: PlaybookTrend[];
  /** Pre-packed products the business could stock at the counter or sell online. */
  products: PlaybookProduct[];
  /** Industry-specific competitive moves (the common ones are in COMMON_MOVES). */
  moves: PlaybookMove[];
  /** Care tips the business can send its customers (reviewed before sending). */
  customerTipTopics: string[];
  /** Whether customer messages may include prescriptions from a registered practitioner. */
  prescriptions: boolean;
}

/** What almost every local business in India needs to stay competitive. */
export const COMMON_MOVES: PlaybookMove[] = [
  { area: "Google Business Profile", action: "Claim and complete it: hours, services, 10+ real photos, weekly posts. Most local searches end on Maps.", priority: "high" },
  { area: "Reviews", action: "Ask every happy customer for a Google review the same day (QR at the counter + WhatsApp link). Reply to every review within 48 hours.", priority: "high" },
  { area: "WhatsApp Business", action: "Set up catalogue, quick replies, away message and labels; answer within 5 minutes during working hours — unanswered enquiries go to competitors.", priority: "high" },
  { area: "Online booking / ordering", action: "Offer a booking or order link in bio, Google profile and WhatsApp so customers can act at night.", priority: "medium" },
  { area: "Repeat customers", action: "Keep a simple customer list with consent, send useful follow-ups and reminders, and run a referral reward.", priority: "medium" },
  { area: "Payments", action: "UPI QR at the counter and payment links on WhatsApp; show prices transparently where you can.", priority: "medium" },
  { area: "Local content", action: "Post 3–4 times a week with local language and landmarks; festivals and seasons drive the biggest local spikes.", priority: "medium" },
  { area: "Data protection", action: "Record consent before messaging customers, keep their data only as long as needed and limit staff access (DPDP Act 2023 / Rules 2025).", priority: "high" },
];

const SEASONAL_INDIA: PlaybookTrend = {
  title: "Festival and season calendar",
  why: "Diwali, wedding season, monsoon and summer change what local customers search for and buy.",
  action: "Plan two posts and one offer per major festival two weeks in advance.",
  horizon: "seasonal",
};

const BY_INDUSTRY = {
  "healthcare-dental": {
    trends: [
      { title: "Clear aligners and smile design", why: "Young professionals ask for invisible braces and pre-wedding smile makeovers.", action: "Explain aligner vs braces cost and timeline honestly; show real (consented) case journeys.", horizon: "now" },
      { title: "Painless and anxiety-free dentistry", why: "Fear is the top reason people delay visits.", action: "Show the clinic, the team and what a first visit feels like.", horizon: "now" },
      { title: "Preventive and paediatric care", why: "Parents look for gentle first visits and cavity prevention.", action: "Run a monthly kids' check-up morning; post school-holiday reminders.", horizon: "next-3-months" },
      { title: "Transparent pricing searches", why: "'Implant cost in <city>' style searches are rising and competitors avoid them.", action: "Publish price ranges with what affects the cost.", horizon: "now" },
      SEASONAL_INDIA,
    ],
    products: [
      { name: "Sensitivity toothpaste", category: "Oral care", why: "Patients ask for it after cleaning and whitening." },
      { name: "Interdental brushes and floss picks", category: "Oral care", why: "Recommended after scaling; easy add-on at checkout." },
      { name: "Kids' toothbrush and fluoride toothpaste kits", category: "Paediatric", why: "Parents buy after a child's visit." },
      { name: "Aligner cases and cleaning crystals", category: "Orthodontic", why: "Every aligner patient needs them; repeat purchase." },
      { name: "Alcohol-free mouthwash", category: "Oral care", why: "Common post-procedure recommendation." },
      { name: "Orthodontic wax and soft-bristle brushes", category: "Orthodontic", why: "Braces patients need them in the first weeks." },
    ],
    moves: [
      { area: "Recall reminders", action: "Send 6-month check-up reminders to every consented patient; recalls are the cheapest new revenue.", priority: "high" },
      { area: "Treatment plans", action: "Share written plans and prescriptions digitally so patients can re-read and share with family.", priority: "medium" },
    ],
    customerTipTopics: ["What to eat after a tooth extraction", "A gum-friendly breakfast", "Caring for aligners with tea and coffee", "Brushing routine for children", "Handling sensitivity after whitening"],
    prescriptions: true,
  },
  "healthcare-clinic": {
    trends: [
      { title: "Preventive health check-up packages", why: "Families compare packages for parents and themselves online.", action: "List clear packages with what is included and the price.", horizon: "now" },
      { title: "Lifestyle disease management", why: "Diabetes, thyroid and BP care need regular follow-up and diet guidance.", action: "Offer follow-up plans and send consented patients reminders and diet tips.", horizon: "now" },
      { title: "Teleconsultation follow-ups", why: "Patients prefer quick follow-ups without travel (within telemedicine guidelines).", action: "Offer video follow-ups for stable patients and share e-prescriptions securely.", horizon: "next-3-months" },
      { title: "Monsoon and seasonal illness", why: "Dengue, viral fever and allergies spike seasonally.", action: "Post prevention tips and extend hours in peak weeks.", horizon: "seasonal" },
      SEASONAL_INDIA,
    ],
    products: [
      { name: "Digital BP monitor and glucometer strips", category: "Home monitoring", why: "Chronic patients need them and ask the clinic which to buy." },
      { name: "ORS sachets and electrolyte drinks", category: "Hydration", why: "Seasonal demand during summer and fever outbreaks." },
      { name: "Pre-packed first-aid kits", category: "First aid", why: "Easy family purchase." },
      { name: "Sugar-free snacks and diabetic-friendly atta", category: "Nutrition", why: "Diabetic patients look for trusted options." },
      { name: "N95 masks and sanitiser", category: "Hygiene", why: "Pollution season and outbreaks." },
      { name: "Multivitamin and vitamin D (OTC)", category: "Supplements", why: "Frequently asked about; stock only OTC items." },
    ],
    moves: [
      { area: "Follow-up system", action: "Message each consented patient their prescription, diet advice and follow-up date the same day.", priority: "high" },
      { area: "Wait-time transparency", action: "Share live queue or appointment slots on WhatsApp; waiting time drives bad reviews.", priority: "medium" },
    ],
    customerTipTopics: ["What to eat in the morning with diabetes", "Staying hydrated during fever", "A heart-friendly Indian breakfast", "Sleep habits for better BP", "Monsoon infection prevention at home"],
    prescriptions: true,
  },
  fitness: {
    trends: [
      { title: "Strength training for women and 40+", why: "Fastest-growing gym segment in Indian cities.", action: "Run beginner strength batches with female coaches.", horizon: "now" },
      { title: "Hybrid and online coaching", why: "Members want home plans between visits.", action: "Sell a monthly online plan with check-ins on WhatsApp.", horizon: "now" },
      { title: "Protein-aware Indian diets", why: "Vegetarian protein questions dominate searches.", action: "Share simple veg protein meals and portion guides.", horizon: "now" },
      { title: "New-year and pre-wedding transformations", why: "Predictable spikes in sign-ups.", action: "Launch 8–12 week programs ahead of these windows.", horizon: "seasonal" },
    ],
    products: [
      { name: "Whey and plant protein (sealed, FSSAI-licensed)", category: "Nutrition", why: "Members buy where they train." },
      { name: "Shakers and bottles", category: "Accessories", why: "Low cost, branded merchandise." },
      { name: "Resistance bands and grips", category: "Equipment", why: "Home-plan add-on." },
      { name: "Electrolyte and pre-packed protein bars", category: "Nutrition", why: "Impulse buys after sessions." },
    ],
    moves: [
      { area: "Retention", action: "Message members who missed a week; churn is decided in the first 60 days.", priority: "high" },
      { area: "Progress tracking", action: "Monthly progress check-ins with photos (consented) and measurements.", priority: "medium" },
    ],
    customerTipTopics: ["What to eat before a morning workout", "Vegetarian protein for the day", "Recovery and sleep", "Staying active while travelling"],
    prescriptions: false,
  },
  beauty: {
    trends: [
      { title: "Skin-first and ingredient-led care", why: "Customers ask about niacinamide, SPF and routines, not just services.", action: "Explain routines simply; recommend based on skin type.", horizon: "now" },
      { title: "Bridal and pre-wedding packages", why: "Wedding season drives the highest-value bookings.", action: "Bundle trials, packages and family offers early.", horizon: "seasonal" },
      { title: "Men's grooming", why: "Growing segment with frequent visits.", action: "Add quick grooming packages and weekday offers.", horizon: "next-3-months" },
    ],
    products: [
      { name: "Sunscreen SPF 50", category: "Skincare", why: "Most-asked product after facials." },
      { name: "Hair serums and masks", category: "Haircare", why: "Post-treatment care increases results." },
      { name: "Travel-size skincare kits", category: "Skincare", why: "Gift and wedding-season demand." },
      { name: "Pre-packed bridal kits", category: "Bridal", why: "High-value seasonal bundle." },
    ],
    moves: [{ area: "Rebooking", action: "Rebook before the client leaves and send a reminder 3 weeks later.", priority: "high" }],
    customerTipTopics: ["Morning skincare in summer", "Aftercare for hair colour", "Pre-bridal skin routine"],
    prescriptions: false,
  },
  restaurant: {
    trends: [
      { title: "Healthy and high-protein menus", why: "Diners filter for millet, protein and low-oil options.", action: "Add a few clearly labelled healthy dishes.", horizon: "now" },
      { title: "Direct online ordering", why: "Aggregator commissions eat margins.", action: "Offer WhatsApp ordering with a small direct-order perk.", horizon: "now" },
      { title: "Regional and home-style food", why: "Authentic local dishes travel well on reels.", action: "Feature one signature regional dish per week.", horizon: "now" },
      SEASONAL_INDIA,
    ],
    products: [
      { name: "Packaged pickles and chutneys (FSSAI labelled)", category: "Retail", why: "Signature flavours sold at the counter." },
      { name: "Ready-to-cook spice mixes", category: "Retail", why: "Brand extension with long shelf life." },
      { name: "Festive sweet boxes", category: "Seasonal", why: "Diwali and wedding gifting." },
    ],
    moves: [{ area: "Menu on Google", action: "Keep the menu, photos and prices updated on Google and aggregators.", priority: "high" }],
    customerTipTopics: ["Today's special", "Festive pre-orders"],
    prescriptions: false,
  },
  ecommerce: {
    trends: [
      { title: "Quick-commerce expectations", why: "Customers expect fast delivery and real-time stock.", action: "Show delivery times clearly and keep stock accurate.", horizon: "now" },
      { title: "Video-first product discovery", why: "Short videos convert better than static listings.", action: "Shoot a 15-second demo for every hero product.", horizon: "now" },
      SEASONAL_INDIA,
    ],
    products: [
      { name: "Bundles of best sellers", category: "Merchandising", why: "Raises order value." },
      { name: "Gift-ready packaging", category: "Seasonal", why: "Festival gifting demand." },
    ],
    moves: [{ area: "Abandoned carts", action: "Follow up on WhatsApp within an hour (with consent).", priority: "high" }],
    customerTipTopics: ["How to use the product", "Care instructions"],
    prescriptions: false,
  },
  education: {
    trends: [
      { title: "Results and proof", why: "Parents compare outcomes and faculty.", action: "Share consented student results and teaching methods.", horizon: "now" },
      { title: "Hybrid classes", why: "Recorded lessons plus live doubt-solving is expected.", action: "Offer recordings and a weekly live doubt session.", horizon: "now" },
      { title: "Admission season", why: "Enquiries cluster before term starts.", action: "Run demo classes and open houses 4–6 weeks earlier.", horizon: "seasonal" },
    ],
    products: [
      { name: "Printed notes and practice books", category: "Study material", why: "Students buy where they study." },
      { name: "Stationery kits", category: "Retail", why: "Convenient add-on." },
    ],
    moves: [{ area: "Parent updates", action: "Send monthly progress updates to parents with consent.", priority: "high" }],
    customerTipTopics: ["A focused morning study routine", "Exam-week food and sleep"],
    prescriptions: false,
  },
  "real-estate": {
    trends: [
      { title: "Video walkthroughs", why: "Buyers shortlist online before visiting.", action: "Post a walkthrough for every listing.", horizon: "now" },
      { title: "Locality guides", why: "Searches for schools, commute and prices per area.", action: "Publish one locality guide a week.", horizon: "now" },
    ],
    products: [{ name: "Home-buying checklist (free download)", category: "Lead magnet", why: "Captures enquiries." }],
    moves: [{ area: "Response time", action: "Reply to portal enquiries within 15 minutes.", priority: "high" }],
    customerTipTopics: ["Documents to check before buying", "Home loan basics"],
    prescriptions: false,
  },
  "personal-brand": {
    trends: [
      { title: "Niche expertise series", why: "Consistent series build authority faster than one-offs.", action: "Pick one weekly series format.", horizon: "now" },
      { title: "Community and newsletters", why: "Owned audiences protect against algorithm changes.", action: "Start a WhatsApp channel or newsletter.", horizon: "next-3-months" },
    ],
    products: [{ name: "Templates, guides or workshops", category: "Digital products", why: "Monetises expertise." }],
    moves: [{ area: "Consistency", action: "Batch-create a month of content in one sitting.", priority: "high" }],
    customerTipTopics: ["Weekly tip from your niche"],
    prescriptions: false,
  },
  finance: {
    trends: [
      { title: "Tax-season planning", why: "Searches spike before the financial year ends and filing deadlines.", action: "Publish checklists two months ahead.", horizon: "seasonal" },
      { title: "Simple explainers", why: "First-time investors want plain-language guidance.", action: "Short explainers without return promises.", horizon: "now" },
    ],
    products: [{ name: "Financial planning checklist", category: "Lead magnet", why: "Captures qualified enquiries." }],
    moves: [{ area: "Compliance", action: "Avoid return guarantees; keep required disclaimers on every post.", priority: "high" }],
    customerTipTopics: ["Documents to keep ready for tax filing", "Building an emergency fund"],
    prescriptions: false,
  },
} satisfies Partial<Record<Industry, Playbook>>;

/** Skin, general-physician, physiotherapy, homeopathy and Ayurveda clinics use the general clinic playbook until they get their own. */
export const PLAYBOOKS: Record<Industry, Playbook> = {
  ...BY_INDUSTRY,
  "healthcare-skin": BY_INDUSTRY["healthcare-clinic"],
  "healthcare-physician": BY_INDUSTRY["healthcare-clinic"],
  "healthcare-physio": BY_INDUSTRY["healthcare-clinic"],
  "healthcare-homeopathy": BY_INDUSTRY["healthcare-clinic"],
  "healthcare-ayurveda": BY_INDUSTRY["healthcare-clinic"],
};

export function playbookFor(industry: Industry): Playbook {
  return PLAYBOOKS[industry] ?? PLAYBOOKS["healthcare-clinic"];
}

export function isRegulatedHealth(industry: Industry) {
  return industry === "healthcare-dental" || industry === "healthcare-clinic";
}
