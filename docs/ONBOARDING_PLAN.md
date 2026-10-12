# Onboarding and local-business focus — plan

Status: **proposal, not started** (2026-10-12). Written for the team; nothing here is implemented.

Goal: make Sitare feel natural to **owners of small and medium clinics and other local businesses in India**,
who mostly work on a phone, think and talk in Hindi or Hinglish, and are not marketers. Onboarding should
collect what the generator needs in minutes, mostly by tapping, speaking or uploading, and every later feature
should use what it learned.

Everything below stays inside the four `main` modules (Business Profile, Brand Assets, Content Ideas, AI
Generator; see [MVP_SCOPE.md](MVP_SCOPE.md)). Related: [GENERATION_PIPELINE_PLAN.md](GENERATION_PIPELINE_PLAN.md),
[VIDEO_PIPELINE_PLAN.md](VIDEO_PIPELINE_PLAN.md), [DATA_MODEL.md](DATA_MODEL.md).

## 1. What we found in the current code

| Area | Today | Gap for a local clinic owner |
|---|---|---|
| Onboarding (`src/app/onboarding`) | One English form: name, industry (10 fixed values), city, handle, platforms, description | Asks for a social handle first (many clinics have none), no phone/WhatsApp/address/hours/doctors, no brand, no photos, no language choice. Defaults to Instagram + YouTube |
| Profile (`BrandProfile` on `Workspace`) | services/audience/USP/goals as free text; `language` is a free string (`"English"`) | Nothing structured enough to put a phone number, timing or doctor's name on a post. Free-text language can't drive fonts, TTS, QC or UI |
| Generator form | Asks industry, audience, tone, platform, format on every run | The profile already knows most of this; owners should only say *what* the post is about |
| Pipeline | Copy is generated in `brand.language`; composer loads Noto Sans Devanagari when it sees Devanagari | Char-width estimates are Latin-only; contact details are not a deterministic part of the layout; unverified that Satori shapes conjuncts correctly; QC has no Hindi/script check and no regulatory check |
| Content Ideas | Live trends (Google Trends RSS, GDELT, Calendarific) matched by one LLM call; state-level regions for India | No clinic/vertical knowledge (seasons, health-awareness days), no festival-greeting shortcuts, English-only |
| Assets | Type, description, tags, usage | No "contains a person / consent on file", no vertical checklist ("clinic front, doctor, equipment"), no phone-camera or WhatsApp-share path |
| UI | English only, email + password sign-up, dark theme | No Hindi UI (already on the roadmap: "UI translation, Hindi first") |

## 2. Regulatory finding that shapes the product (verify before building)

Clinics are the first target segment, and Indian medical advertising is tightly regulated. Secondary sources
report that the **NMC issued new ethical-advertising guidelines on 6 Oct 2026**, applying to registered doctors and
clinical establishments, covering social media and AI-generated promotion. As summarised by news and compliance
sites (not the primary text; get the NMC notice and have a medical-law advisor review it):

- no soliciting patients or promoting procedures/profit-based services on social media;
- no patient testimonials, and no fake or paid reviews;
- no superlatives ("best doctor"), unverified patient counts or accolades, or guaranteed/"painless" claims without proof;
- AI-generated promotional content restricted, and permitted AI content must be labelled as AI-generated;
- doctors stay responsible for content an agency or tool publishes for them.

Sources: [South First](https://thesouthfirst.com/health/doctors-on-instagram-nmc-says-no-to-patient-testimonials-paid-ads-ai-promotions-and-guaranteed-claims/),
[Medical Dialogues](https://medicaldialogues.in/amp/health-news/nmc/nmc-issues-ethical-advertising-public-communication-guidelines-for-doctors-hospitals-details-180731),
[Omnicuris](https://www.omnicuris.com/medshots/daily_updates/nmc-ethical-advertising-guidelines-ai-testimonials-rules_08-Oct-26_08-15).
ASCI's healthcare rules (claims must be substantiated; qualified-expert disclosure) apply in parallel.

Consequences:

1. For clinics the product is **patient education and health awareness, authored by the doctor**, not promotion.
   Default clinic content mix shifts to educational, myth-busting, FAQ, seasonal health tips and "clinic info"
   (timings, address). "Testimonial", "before-after" and offer/discount categories are **off by default** for
   clinic verticals.
2. A **compliance rule set** per vertical lives as data (not hard-coded), is applied in script generation and
   again as a QC check, and can block or warn.
3. AI-generated imagery may need an on-image label; make it a vertical rule rather than assuming.
4. This is a product-risk decision for the owner of Sitare, not just engineering. See open decisions.

Non-clinic verticals (salon, gym, coaching, restaurant, retail) have ordinary ASCI/consumer-law rules and can be
more promotional.

## 3. Design principles

1. **Ask little, infer a lot.** A first run of 3–5 minutes and about 8 required answers. Everything else is
   offered later, at the moment it improves a result ("Add your clinic timings to put them on posts").
2. **Tap, speak, or upload before typing.** Icon cards, chips with suggested services, a voice note, a photo of the
   visiting card or clinic board.
3. **Language first.** The first screen asks for language; the rest of onboarding is in it.
4. **Confirm, don't author.** AI pre-fills from voice/photo/website; the owner confirms or edits cards.
5. **Facts are data, not prose.** Phone, WhatsApp, address, hours, doctor name and registration number are stored
   structured and *rendered deterministically* on posts. The LLM never types them.
6. **Phone-first.** Mobile layout is the primary design; installable PWA; client-side image compression for
   slow connections; native share sheet to WhatsApp.
7. **Time to first win.** Onboarding ends by generating a first post with the data just entered.
8. **Provider-agnostic, free where possible.** Every new capability (STT, transliteration, translation, TTS) goes
   behind the existing abstraction pattern (`src/lib/ai/*`), with an offline mock like the rest.

## 4. Languages: model the right thing

Free-text `language: "English"` is replaced by three separate settings:

| Setting | Values | Drives |
|---|---|---|
| **UI language** (per user) | `en`, `hi` (more later) | Interface strings, dates/numbers (`hi-IN`, lakh/crore grouping, ₹) |
| **Content language** (per workspace, overridable per generation) | `en`, `hi` (Devanagari), `hinglish` (Hindi in Roman script), later `mr`, `gu`, `bn`, `ta`, … stored as BCP-47-style codes | Script prompts, fonts, TTS, subtitles, QC checks |
| **Patient/customer languages** (list) | same codes | Suggests bilingual posts; picks the default content language |

Hinglish is a first-class option, not an edge case: it is how most small-business owners type and how much Indian
Instagram copy is written. Hindi UI copy should be conversational, keeping common English loan words (रील, पोस्ट,
कैप्शन, अपॉइंटमेंट) rather than formal Sanskritised Hindi. Keep a glossary file so strings stay consistent.

Migration: `Workspace.language` (string) stays readable; a data migration maps `"English"/"Hindi"/"Hinglish"` to
codes; add `contentLanguage` and `languages String[]`, deprecate the old column after one release.

## 5. Onboarding flow (replaces `/onboarding`)

Resumable: each step saves a draft on the server (`onboardingStep`, `onboardingCompletedAt` on the workspace
details), so closing the browser or switching phones loses nothing.

| # | Screen | What happens | Data |
|---|---|---|---|
| 0 | **Language** | Two large buttons: हिन्दी / English (Hinglish typing is always accepted). Sets UI language and a suggested content language | `uiLanguage` |
| 1 | **Who are you?** | Icon grid of business types with Hindi+English labels (Dental, Skin & hair, General physician, Physio, Eye, Child, Women's health, Ayurveda/Homeopathy, Lab/pharmacy, Vet, then Salon, Gym/yoga, Coaching, Restaurant/sweets, Retail, Other). Business name, **locality + city** (autocomplete). Sub-specialty chips for clinics | `vertical`, `specialty`, `name`, `city`, `locality` |
| 2 | **Fill it in for me** (optional, skippable) | Any of: (a) **record a 1-minute voice note** in Hindi/Hinglish/English ("tell us about your clinic: what you treat, who comes, timings, what makes you different"), (b) **photo of visiting card / board / letterhead / brochure**, (c) **website or Google Maps link**. AI extracts into the confirmation cards below | draft of all fields |
| 3 | **Confirm and fix** | Editable cards, one thing each: **Services** (suggested chips per specialty, tap to select, add own), **Doctors/team** (name, qualification, registration no., photo; clinics only), **Timings** (weekly grid with presets "Mon–Sat 10–7, Sun closed", lunch break), **Contact** (call number, **WhatsApp number**, address, Google Maps link), **Who visits you** (age/gender/area chips), **What do you want** (more appointments / regular check-ups / reputation / festival greetings / new service launch) | `services`, `team`, `hours`, `contact`, `audience`, `goals` |
| 4 | **Look and feel** | Logo upload (or "use my name as logo"); colours auto-picked from the logo/board and shown as 3 palettes to tap; **tone chosen by sample, not label** (show the same caption written three ways in the owner's language; they tap the one that sounds like them); narrator voice preview in Hindi | `logo`, `colors`, `tone`, `voice` |
| 5 | **Your photos** | Camera/gallery upload with a checklist tailored to the vertical ("Clinic front, Reception, Doctor, Equipment, Team"); auto-tagging by a vision model (existing asset description/tags); a flag for "patient visible – consent?" | `Asset` rows |
| 6 | **Rules for your posts** | Clinics: confirm doctor name and registration number to show, understand "no testimonials / no guarantee claims" mode, acknowledge AI-label rule. Others: "anything we must never say?" (free text + chips) | `compliance` |
| 7 | **First post** | Offer 3 suggested topics (seasonal + specialty) → generate immediately → preview → "share on WhatsApp / download" | first `ContentGeneration` |

Required to finish: language, business type, name, city, one contact number, at least 2 services. Everything else
shows up in a **profile-strength meter** in Settings and as contextual nudges in Ideas and the Generator.

Sign-in changes (small): add **Google sign-in** (Supabase OAuth, free) and email magic link next to
email/password; Hindi copy on login. Phone OTP is the norm in India but SMS costs money and requires DLT
registration, so it is a later paid option, not part of this plan.

## 6. Data model

Keep `Workspace` as it is; add structure beside it (smallest change, consistent with the existing "brand fields on
Workspace" decision, which already notes a table split once more is needed; this is that point).

```
BusinessDetails (1:1 Workspace)
  vertical, specialty[]            // from the vertical pack
  uiLanguage? (on User), contentLanguage, languages[]
  phone, whatsapp, email, website, mapsUrl
  addressLine, locality, city, state, pincode, lat?, lng?
  hours Json                       // [{days, open, close}], closedDays, breaks
  appointmentMode                  // call | whatsapp | walk-in | online-link
  audience Json                    // ageBands[], gender, areas
  serviceDetails Json              // [{name, nameHi?, note?, priceFrom?}]; Workspace.services stays as the simple list
  compliance Json                  // ruleset id, flags (showTestimonials, showPrices, aiLabel...), doctorRegNo shown?
  onboardingStep, onboardingCompletedAt, profileStrength

TeamMember (n:1 Workspace)         // doctors / staff
  name, role, qualification, registrationNo, experienceYears, photoAssetId, languages[], showOnPosts

Asset (extend)
  containsPeople Boolean, consentOnFile Boolean, checklistKey?
```

Zod schemas per vertical validate `serviceDetails`/`audience`; shared by server actions and tests like
`workspaceProfileSchema` today. Phone numbers normalised to E.164 (`libphonenumber-js`, MIT).

### Vertical packs (data, not code)

`src/lib/verticals/<vertical>.ts` (or JSON): suggested services (EN+HI), question tweaks, default platforms,
default content pillars and mix, seasonal/health-awareness calendar, photo checklist, hashtag seeds (EN+HI),
compliance ruleset id, sample topics. Industry-level, not business-specific, so this respects "do not hard-code
business-specific data". The 10-value `Industry` union becomes `vertical` + `specialty`, with a mapping so the 12
files that use `Industry` keep working during migration.

Priority order: **clinics first** (dental, skin/hair, general physician, physio, eye, child, women's health, AYUSH,
lab/pharmacy), then salon/parlour, gym/yoga, coaching, restaurant/sweets, retail.

## 7. Changes to existing features

### Business Profile / Settings
- Re-section the form (Business, Contact & timings, Doctors/team, Brand, Language, Rules); same components as
  onboarding cards so there is one implementation.
- Profile-strength meter and "what this improves" hints.
- Content-language and voice pickers show Hindi-capable options first.

### Content Ideas
- **Vertical + city aware**: ideas draw on the pack's seasonal calendar (monsoon/dengue, summer skin, winter joints,
  Diwali dental, exam-season eye strain, World Oral Health/Diabetes/Heart Days) alongside live trends.
- **Festival quick-actions**: one-tap greeting posts for Indian festivals (Calendarific already feeds dates, but
  free tier is limited and misses many regional/lunar festivals, so ship a curated JSON calendar and use
  Calendarific for verification).
- Local signals: weather/AQI-triggered topics (heatwave, bad air, humidity) via [Open-Meteo](https://open-meteo.com/en/pricing)
  — **free tier is non-commercial only; commercial use needs a paid plan or self-hosting** (verify terms).
- Ideas and "why now" explanations written in the content language, in plain words.
- Clinic mode filters unsafe trend topics harder (health scares, celebrity illness) and never suggests testimonial
  or before/after ideas.

### AI Generator
- Form collapses to **topic only** (typed or spoken, any of the three languages); industry, audience, tone and
  platform come from the profile under an "Advanced" toggle.
- **Post type shortcuts** per vertical: Health tip, Myth vs fact, FAQ, Festival wishes, Clinic timings/closed
  notice, Meet the doctor, New service, Health camp/event, Seasonal advice.
- Per-generation language choice (Hindi / Hinglish / English / bilingual).
- Output actions: **Share to WhatsApp / Status** via the Web Share API with the file attached, download, copy
  caption (publishing APIs stay on the roadmap).

### Generation pipeline
- Script prompts get a language contract: script (Devanagari vs Roman), register (respectful *aap*), code-mixing
  rules, numerals, no stiff Sanskritised words, honorifics for doctors ("Dr.").
- **Contact footer and doctor line are rendered by the composer** from structured data (phone/WhatsApp/address/
  hours), never from LLM text. Layout slot added to the templates.
- Composer: Devanagari-aware width estimation and line breaking (current `CHAR_WIDTH_EM` is Latin-only); add
  Devanagari-capable brand fonts (Poppins and Noto Sans Devanagari already cover it; add Hind, Mukta, Baloo 2,
  Noto Serif Devanagari, Tiro Devanagari Hindi; all OFL on Google Fonts).
- Video: Hindi subtitles (libass uses HarfBuzz so shaping is fine in the ffmpeg path; check Shotstack),
  Hindi-capable narrator list, pronunciation of numbers and English words inside Hindi sentences.
- **Quality check additions**: (a) script-mix check (Devanagari/Latin ratio matches the chosen content language),
  (b) Hindi/Hinglish spelling and grammar review in the existing LLM copy review, (c) **compliance review** from the
  vertical ruleset (blocks guarantees, superlatives, testimonials, price lures where the ruleset forbids them),
  (d) contact details on the image must equal the profile values, (e) AI-label present when the ruleset requires it.

### Brand Assets
- Upload via phone camera and gallery; client-side compression (`browser-image-compression`, MIT) for slow
  networks; installed-PWA **share target** so owners can share photos from WhatsApp straight into Sitare.
- Vision auto-tagging; people/consent flags; assets with unconsented patients are never auto-selected.
- Vertical photo checklist with progress; stock fallback (existing `stock` source) never labelled as the clinic's
  own doctor or premises.

### Landing page and auth
- Hindi landing variant with clinic-focused copy and examples; Hindi login/sign-up; Google sign-in.

## 8. Open-source and free tools

Licences and limits as found on 2026-10-12; re-check each before adoption.

| Need | Pick | Why / caveat |
|---|---|---|
| UI translation | **[next-intl](https://next-intl.dev)** (MIT) in cookie-locale mode (no URL prefixes), else a small typed `t()` with `en.json`/`hi.json` and a key-parity test | Next here is 16.x with breaking changes: read `node_modules/next/dist/docs/01-app/02-guides/internationalization.md` and spike compatibility first (the docs fetch failed in this session, so compatibility is unverified) |
| Voice input in browser | **Web Speech API** (`hi-IN`) | Free, instant, no server cost; Chromium/Android only and audio goes to the browser vendor. Use it as the first path |
| Voice input fallback | **Whisper large-v3-turbo on Cloudflare Workers AI** (already our image provider) behind a new `speech-to-text` abstraction; Gemini audio as alternative | Free-tier size is unclear (sources conflict: ~10 min/day vs ~10k neurons/day), Hindi error rates for Whisper are notable (reported ~25% WER). Test on real clinic-owner audio, show the transcript for editing, never auto-submit |
| Better Hindi STT later | **AI4Bharat IndicConformer / IndicWhisper** (open weights) self-hosted | Higher Hindi accuracy; needs GPU hosting, so only if usage justifies it |
| Typing Hinglish → Devanagari | LLM transliteration through the existing LLM layer; [`@indic-transliteration/sanscript`](https://github.com/indic-transliteration/sanscript) (MIT) for deterministic ITRANS/IAST only | Sanscript is rule-based, not natural Hinglish; AI4Bharat IndicXlit is better but heavy to host |
| Translation of UI strings and idea text | LLM draft + native-speaker review for UI; **IndicTrans2** (MIT) self-hosted option for bulk | MIT for weights; training data has mixed licences |
| Hindi voiceover | Existing Gemini TTS; open option **Indic Parler-TTS** (AI4Bharat) | Licence reported as Apache-2.0 by most sources but MIT by one; model is gated: read the Hugging Face card. Meta MMS-TTS is non-commercial: avoid |
| Fonts | Noto Sans/Serif Devanagari, Hind, Mukta, Baloo 2, Tiro Devanagari Hindi, Poppins | All SIL OFL on Google Fonts |
| Colour extraction | `node-vibrant` (MIT) or a small quantiser on top of `sharp` (already a dependency) | |
| City/locality autocomplete | [Photon](https://github.com/komoot/photon) / OpenStreetMap Nominatim (ODbL, attribution, rate limits); a bundled India state/city list for the common case | Avoid Google Places (paid) |
| Website → profile prefill | `fetch` + `@mozilla/readability` (MIT) → LLM extraction → confirmation cards | Do not scrape Instagram/Facebook (platform terms); use user-uploaded screenshots instead |
| Card/board/brochure → profile | Vision LLM through the existing abstraction (Gemini/Claude/GPT); Tesseract.js (Apache-2.0) with Hindi traineddata as an offline fallback | Free Gemini quotas are tiny (about 20 requests/model/day, see memory notes): onboarding needs a paid key at any real volume |
| Phone numbers | `libphonenumber-js` (MIT) | E.164, WhatsApp `wa.me` links |
| Image compression | `browser-image-compression` (MIT) | |
| Offline/installable | Native Next.js manifest + small service worker (no heavy PWA library) | Web Share Target works on installed Android PWAs |
| Weather/AQI signals | Open-Meteo | Non-commercial free tier only; see above |

## 9. Delivery plan

Small, testable steps; each ends with `npm run check`. Do the work on a branch cut from `main` (current branch is
`feature/audio-voice-music` with uncommitted asset-video work, which this plan does not touch).

**Phase 0 — Spikes and decisions (2–3 days)**
- Render Hindi through the composer (conjuncts क्ष त्र ज्ञ, matras, long lines) on Satori and in ffmpeg/Shotstack
  subtitles; **this decides whether Satori can stay for Hindi** (fallback: shape with HarfBuzz and draw text as
  paths, or switch the composer text layer).
- Hindi script/QC prompts evaluated on ~30 golden topics for Hindi, Hinglish, English; pick default models per
  language (cost-aware routing already exists).
- next-intl vs in-house `t()` on Next 16.
- Get the primary NMC notice; legal/medical review of the first compliance ruleset.
- Web Speech vs Whisper quality on real recordings.

**Phase 1 — Foundations**
1. Language model (UI/content/audience) + migration + `contentLanguage` through script prompts and QC script check.
2. `BusinessDetails`, `TeamMember`, asset flags; migrations with RLS; repositories (static + Prisma); Zod schemas; tests.
3. Vertical packs: clinic verticals first; replace the `Industry` union with `vertical` + mapping.
4. UI i18n scaffolding, Hindi strings for onboarding, Settings, Generator, Ideas, login.

**Phase 2 — New onboarding**
5. Step shell, resumable drafts, profile-strength meter, mobile layout, Google sign-in.
6. Cards: language, business type, services, timings, contact, doctors, tone-by-sample.
7. Brand step: logo, colour extraction, palettes; photo step with checklist, compression, auto-tagging.
8. Smart prefill: voice note, card/board photo, website → extraction → confirmation cards.
9. First-post step wired to the generator.

**Phase 3 — Make the rest of the app use it**
10. Generator: topic-only form, post-type shortcuts, per-generation language, WhatsApp share.
11. Composer: contact/doctor footer slot, Devanagari width/line-break handling, new fonts; Hindi subtitles and voices.
12. Compliance ruleset in script prompts + QC; AI label; consent-aware asset selection.
13. Ideas: vertical seasonal calendar, festival quick-actions, Hindi ideas, weather/AQI signals.
14. Landing/login Hindi; PWA install and share target.

**Phase 4 — Learn from real clinics**
15. Pilot with 5–10 clinics; watch onboarding drop-off per step, time to first post, and edits owners make to
    AI-filled cards; adjust vertical packs and Hindi copy.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Hindi rendering broken in the composer (shaping, line breaks) | Phase 0 spike before any Hindi UI promise; visual checks on a fixed test string set |
| Hindi LLM/STT quality uneven | Golden-set evaluation; show transcripts and extracted cards for confirmation; per-language model routing |
| Regulatory exposure for clinics | Ruleset as reviewed data, QC blocking, doctor-authored framing, clear disclaimer that Sitare is not legal advice; legal review before launch |
| Free-tier limits (Gemini ~20/day, Cloudflare allocations) | Prefill features degrade to manual cards; paid key for pilots; budget per onboarding recorded in generation cost tracking |
| Too many questions, drop-off | ≤8 required answers; everything else progressive; measure per-step completion |
| Scope creep into feature branches | Plan stays within the four `main` modules; publishing/analytics remain on the roadmap |

## 11. Open decisions

1. **Clinic compliance posture**: block risky content, or warn and let the doctor decide? (Recommended: block
   testimonial/guarantee/superlative content by default for clinics, with a documented override.)
2. **First clinic specialties** to build packs for (recommended: dental, skin/hair, general physician, physio).
3. **Languages for launch**: Hindi + Hinglish + English (recommended), regional languages after the pilot.
4. **Sign-in**: Google + magic link now, phone OTP later (recommended), or budget for SMS OTP now.
5. **Paid AI key** for the pilot, since onboarding prefill and Hindi quality depend on it.
