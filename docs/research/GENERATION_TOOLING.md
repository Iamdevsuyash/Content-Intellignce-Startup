# Generation tooling research — build vs buy

Research date: 2026-10-05. Method: multi-source web research with adversarial verification
(each claim checked by three independent verifiers; a claim needed 2 of 3 to survive).
22 sources fetched, 25 claims verified, 15 confirmed, 10 refuted. Prices change quickly —
re-check before committing to a vendor.

Scope: external tools Sitare could integrate to produce **branded image posts** (current MVP)
and later **15–30 s short videos**, at minimum cost to both end users and the platform owner,
without sacrificing output quality.

## Summary

The cheapest high-quality path for image posts is **AI-generated background + in-house
composition with `next/og` (Satori + Resvg)**. All text, logo and brand colours are rendered
deterministically by Sitare; the image model never draws text. This avoids paid templating APIs
and gives exact brand control.

Estimated cost per image post: **~$0.04–0.06**, **~$0.10 with one regeneration**
(derived estimate, see below).

## Recommended stack — image post (MVP)

| Stage | Choice | Cost / post | Build or buy | Notes |
|---|---|---|---|---|
| Script, caption, QC review | Cheapest capable LLM through the existing `src/lib/ai` layer | ~$0.001–0.005 (unverified estimate) | Already built | Provider-agnostic today |
| Background image | **Gemini "Nano Banana"** (default) and **OpenAI GPT Image 2 (medium)** behind an image-provider interface | ~$0.039 / ~$0.041–0.053 | Buy, behind our abstraction | Most quality models sit in a $0.03–0.04 band, so switching is low-risk |
| Composition (text, logo, colours) | **`next/og`** (bundled with Next.js, MPL-2.0) | $0 | Build | Flexbox-only CSS, TTF/OTF/WOFF fonts |
| Upscale (optional) | Real-ESRGAN on Replicate | ~$0.0014 | Buy | Community model fork |
| Background removal (later) | Self-hosted `rembg` | ~$0 + compute | Build | remove.bg is ~$0.18–0.23/image — 4–5× the image itself |
| Stock fallback | Pexels API | $0 | Buy | 200 req/h, 20k req/month; attribution required |

## Findings

### Composition — build with `next/og` (high confidence, 3-0)
- `@vercel/og` uses Satori + Resvg to convert HTML/CSS (JSX) to PNG; `ImageResponse` ships with
  `next/og`. Satori is MPL-2.0. Custom fonts, text wrapping, nested/remote images and arbitrary
  width/height (e.g. 1080×1350) are supported.
- Limits: only flexbox and a CSS subset (no `display: grid`); fonts must be TTF/OTF/WOFF (not
  WOFF2); 500 KB bundle limit on edge, so fetch AI backgrounds at runtime. Typical social-post
  layouts are achievable with nested flex and absolute positioning.
- Sources: <https://vercel.com/docs/og-image-generation>, <https://github.com/vercel/satori>

### Image generation pricing (medium–high confidence)
- **OpenAI GPT Image 2** is token-billed: $30 / 1M output tokens ($8 / 1M image input,
  $5 / 1M text input; Batch API half price). ≈ $0.006 / $0.053 / $0.211 for 1024×1024 at
  low / medium / high; ≈ $0.005 / $0.041 / $0.165 at 1024×1536. #1 on the Arena.ai
  text-to-image leaderboard (July 2026). (3-0)
- Most production-quality image APIs cost **$0.03–0.04/image**: Ideogram 4 Turbo ~$0.03,
  Recraft V4.1 $0.035, Flux Kontext pro $0.04, Gemini "Nano Banana" ~$0.039. Budget tiers
  $0.005–0.015 (Flux 2 klein, GPT Image 1 Mini low). Imagen 4 was shut down on the Gemini API
  on 2026-08-17. (2-1, vendor blog)
- Sources: <https://developers.openai.com/api/docs/pricing>,
  <https://invideo.io/blog/ai-image-model-pricing/>,
  <https://invideo.io/blog/best-ai-model-text-in-images/>

### Canva — not on the MVP critical path (high confidence, 3-0)
- Canva Autofill (programmatic template fill) is gated to Canva Enterprise; pricing is not
  public and requires sales contact, apart from a limited trial for integrations in development.
- Keep Canva as an optional composer behind the same interface, consistent with CLAUDE.md
  ("Canva is design infrastructure, not the intelligence layer").
- Sources: <https://templated.io/blog/canva-autofill-api-vs-template-automation-api/>,
  <https://community.canva.dev/t/autofill-api-now-gated-to-enterprise-with-a-limited-trial-for-integrations-under-development/8709>

### Templating SaaS build vs buy (low confidence, 2-1, vendor opinion)
- Per-render SaaS (Templated, Bannerbear, Placid) is cheaper below a few thousand renders/month
  when users don't edit; a licensed embedded editor (Polotno, IMG.LY) wins once users need
  hands-on editing or volume is high. For automated posts with no editor, in-house Satori at
  $0 beats both.
- Source: <https://polotno.com/sdk/product/compare/polotno-sdk-vs-templated>

### Post-processing (medium confidence, 3-0)
- Real-ESRGAN upscaling on Replicate ≈ $0.0014/run.
- remove.bg ≈ $0.18–0.23/image → prefer self-hosted `rembg` or provider-native editing.
- Sources: <https://replicate.com/daanelson/real-esrgan-a100>,
  <https://costbench.com/compare/clipdrop-vs-remove-bg/>

### Stock assets (high confidence, 3-0)
- Pexels API: 200 req/hour, 20,000 req/month by default. Must show a prominent Pexels link,
  credit photographers where possible, and must not replicate Pexels' core functionality.
- Source: <https://www.pexels.com/api/documentation/>

### Video (later phase)
- **Rendering is cheap** (high confidence): Shotstack 1 credit = 1 min of render
  ($0.20 subscription / $0.30 PAYG) → ~$0.05–0.15 per 15–30 s video; plans from $39/mo.
  Remotion is free (incl. commercial) for companies of ≤3 employees; 4+ need a Company License
  (Automators tier: $100/mo minimum, $0.01/render). ffmpeg is free.
- **Generative clips dominate cost** (high confidence): Runway Gen-4 Turbo $0.05/s
  (~$0.50 / 10 s), Gen-4.5 $0.12/s. A fully generative 15–30 s video ≈ $0.75–3.60 in clips.
- **Implication:** asset-first video (business photos + stock with motion/overlays, AI clips only
  where needed) keeps a video under ~$0.25.
- Sources: <https://shotstack.io/pricing>, <https://remotion.pro/license>,
  <https://github.com/remotion-dev/remotion/blob/main/LICENSE.md>,
  <https://docs.dev.runwayml.com/guides/pricing>

## Cost estimates (derived, not sourced)

| Output | Estimate |
|---|---|
| Image post, recommended stack | ~$0.04–0.06 |
| Image post, with one regeneration | ~$0.10 |
| Image post, GPT Image 2 high quality | ~$0.17–0.22 |
| Video, asset-first | < ~$0.25 |
| Video, AI-generated clips | ~$1–3 |

Excludes retries beyond one, input-image tokens, storage, egress and hosting.

## Refuted claims (do not rely on these)

- Clipdrop pricing "3 credits for $3" (0-3).
- "No image model renders > 25–30 words reliably" (0-3) — but composing text ourselves is still
  the safer design for brand accuracy.
- Polotno "$249/month flat, no metering" (1-2, 0-3).
- Hailuo 2.3, Sora 2, Seedance 2.0 and Veo 3.1 per-second prices from reseller blogs (all refuted).
- Unsplash API "50/h demo, 5,000/h production" limits (0-3).

## Not covered — research again before use

- Exact prices of cheap LLMs (Gemini Flash, GPT mini, Claude Haiku) for copy and QC.
- TTS / STT (ElevenLabs, OpenAI/Google TTS, Whisper, Deepgram).
- Publishing (Meta Graph API direct vs Ayrshare / Buffer).
- Job queues (Inngest, Trigger.dev, QStash, pg-boss).
- Storage (Supabase Storage vs Cloudflare R2).
- Bannerbear, Placid, Creatomate, IMG.LY, Fabric.js specifics; Ideogram/Recraft text quality.

## Update 2026-10-05 — free providers

A follow-up search looked for providers with a usable free tier.

**LLM (text):** no code changes needed. The `openai` adapter works with any OpenAI-compatible
service through `OPENAI_BASE_URL`.
- Google Gemini (AI Studio): free with no card. Gemini 3 Flash allows about 10 requests/min and
  1,500/day; newer 3.5–3.8 Flash models allow only about 20/day; Flash-Lite allows about 500/day.
  Google cut free quotas by 50–80% in Dec 2025, and free-tier data may be used for training.
- Groq: 30 requests/min. Daily caps are 1,000 for llama-3.3-70b, gpt-oss-120b/20b and
  qwen3.6-27b, and 14,400 for llama-3.1-8b. OpenAI-compatible
  (`https://api.groq.com/openai/v1`). A good fallback.
- OpenRouter `:free` models: 20 requests/min and 50/day, rising to 1,000/day after a one-time
  $10 credit purchase. Cerebras: trial credit only.

**Images:**
- Cloudflare Workers AI: 10,000 free neurons/day, then $0.011 per 1,000 neurons. Per 512×512
  output tile: FLUX.2 [klein] 4B costs 26.05 neurons ($0.000287); FLUX.1 schnell costs 4.80
  neurons per tile plus 9.60 per step. FLUX.2 [klein] 9B costs $0.015 for the first megapixel.
  FLUX.2 models take multipart form data with width/height; schnell takes JSON and has no size
  parameters.
- Hugging Face Inference Providers: $0.10/month free, enough for smoke tests only. Reports
  conflict on whether Together AI still offers a free FLUX tier. Gemini's native image model was
  not confirmed to be on the free API tier.
- Open-weight models for later self-hosting: Qwen-Image-2512 (Apache 2.0; best open model for
  text inside images), HiDream-O1-Image (MIT), FLUX.2 [klein] 4B (Apache 2.0). FLUX.2 [dev] has
  non-commercial terms.
- Sources: <https://openrouter.ai/blog/tutorials/free-llm-apis-compared/>,
  <https://ianlpaterson.com/blog/free-llm-api-2026/>,
  <https://pecollective.com/tools/gemini-free-tier-guide/>,
  <https://developers.cloudflare.com/workers-ai/platform/pricing/>,
  <https://developers.cloudflare.com/changelog/post/2026-01-15-flux-2-klein-4b-workers-ai/>,
  <https://huggingface.co/docs/inference-providers/pricing>,
  <https://www.sevenlabs.site/blogs/open-source-image-generation-models-2026>

**Decision:** Cloudflare FLUX.2 [klein] 4B becomes the default image provider. Gemini and OpenAI
stay planned as optional adapters behind the same interface.

## Decisions taken from this research

1. Image post is the first format. Image providers: originally Gemini (default) and OpenAI;
   **revised 2026-10-05** to Cloudflare Workers AI (FLUX.2 klein 4B, free tier) as default,
   with Gemini/OpenAI as later adapters, all behind an image-provider interface, plus an
   offline mock.
2. Composition is built in-house with `next/og`. Canva remains an optional future composer.
3. Every generation records per-stage cost and model.
4. **Execution model:** a persisted generation job + Next.js `after()` + client polling. No
   external queue for now — zero cost, adequate for a handful of users, and portable to any host.
   Moving to a queue later only changes how the pipeline is started; the job table, API and UI
   stay the same. Revisit when the deployment target is chosen or volume grows.
5. **Short video (2026-10-07):** asset-first, as the research recommended: business photos or
   generated stills with camera motion, typeset overlays and a closing brand card, no AI video
   clips (they would cost ~10–30× more). Rendering sits behind a provider-neutral timeline:
   **ffmpeg** (free, default) and **Shotstack** (hosted, for serverless hosts) are implemented.
   Remotion was not used: its licence needs a paid Company License once the team is 4+ people, and
   the overlays already come from the existing Satori composer. Measured on this machine: an 18.5 s
   1080×1920 render takes 16 s on one CPU core. See `docs/plans/VIDEO_PIPELINE.md`.
