# Short Video Pipeline — Plan and Architecture

Goal (from CLAUDE.md): take **Business Profile + Business Assets + Content Topic** and produce a
**publishable, branded 15–30 second social-media video**. Phase 1 (below) ships a silent,
asset-first vertical video on the same pipeline as image posts.

Related: [GENERATION_PIPELINE_PLAN.md](GENERATION_PIPELINE_PLAN.md) ·
[ARCHITECTURE.md](ARCHITECTURE.md) · [research/GENERATION_TOOLING.md](research/GENERATION_TOOLING.md)

## Sitare owns the intelligence; renderers are infrastructure

CLAUDE.md treats Canva as design infrastructure, not the intelligence layer. The video path
follows the same split, and the boundary is a single, provider-neutral contract: the
**`VideoTimeline`** (`src/lib/video/types.ts`).

| Concern | Owner | Where |
|---|---|---|
| Words: hook, one line per scene, closing line, CTA, caption, hashtags | Sitare (LLM through `runAITask`) | `stages/video-script.ts` |
| Scene plan: what each picture shows, order, camera motion, text position, colours | Sitare (LLM) | `stages/video-storyboard.ts` |
| Pacing: seconds per line from reading speed, 15–30 s total | Sitare (code) | `planVideoTiming` |
| Photo choice: the business's own photos first | Sitare (rules + LLM) | `stages/asset-selection.ts` |
| Pictures no photo can fill | Image model behind `src/lib/ai/image`, checked by Sitare's vision review | `stages/image-generation.ts` |
| Typography, brand colours, logo, contrast, platform safe area | Sitare (composer) | `compose/` (`reel` and `end-card` layouts, overlay mode) |
| Turning the timeline into an MP4 | **Renderer** (ffmpeg or Shotstack) | `src/lib/video` |
| Quality checks and sending work back | Sitare | `stages/quality-check.ts` |

A renderer receives finished pictures, finished text overlays and a timing plan, and returns a
file. It never decides what the video says or shows. Shotstack is integrated today; other
"Canva-like" services (Creatomate, a Canva brand-template export) can be added the same way
without touching the stages.

## Pipeline

Same stages and orchestrator as image posts (`ContentGeneration.format = "video"`):

```
script ─► storyboard ─► asset_selection ─► image_generation ─► composition ─► quality_check
hook +    one scene      business photo     missing pictures,   overlays per    per-scene checks,
2–4       per line +     per scene where    drawn in parallel   scene (Satori)  length, closing
lines     closing card   one fits           + vision review     + renderVideo   card, copy review
```

- **Script** (`videoScriptSchema`): the post fields keep their meaning (`headline` is the hook,
  `supportingLine` and `cta` go on the closing card) plus `beats`, one on-screen line per later
  scene. Most viewers watch muted, so the lines must carry the message on their own.
- **Storyboard**: one `reel` scene per line (the hook first), each with a picture plan, camera
  motion (`zoom-in`, `zoom-out`, `pan-left`, `pan-right`, `none`), text position and colour
  scheme, followed by an `endCard` (logo, business name, closing line, CTA). Text and timing are
  set in code: 1.8 s + 0.3 s per word (the hook gets 0.5 s more), then everything is scaled so the
  video, cross-fades included, lands between 16 and 29 s.
- **Asset selection and image generation** run per scene. One photo is used once per video;
  scenes without a photo are drawn in parallel (`SCENE_CONCURRENCY`) at 1080×1920 and reviewed
  like image posts.
- **Composition** renders each scene's text as a transparent PNG overlay with the same composer as
  posts (the scrim is tuned against that scene's picture). It prepares each picture at 2× size so
  the slow camera moves stay sharp, then builds the timeline and calls `renderVideo`. The MP4 is
  saved as a `generated` asset (`video/mp4`).
- **Quality check**: copy length per line, exact text per scene, text fit and contrast on every
  frame, the CTA on the closing card, 1080×1920, 15–30 s, file size, logo, fonts, the picture
  source and review per scene, and an LLM copy review that reads the lines in order with what each
  picture shows.

### Quality choices

- The hook is on screen from the first frame (no fade), so the platform's cover frame shows it.
- Text stays inside the Reels/Shorts/TikTok safe area (`REEL_SAFE_AREA`: 260 px top, 480 px
  bottom, 150 px right). On video the scrim is a band that fades out below the text, not a solid block.
- Later scenes cross-fade (0.5 s) and their text fades in once the cross-fade settles.
- Output is H.264, yuv420p, BT.709 limited range, 30 fps, `+faststart` (plays everywhere and
  starts streaming before it has fully downloaded). Rendered colours stay within 2–4 levels of the brand colours.
- The closing card's gradient only ever increases text contrast.

## Renderers

`VIDEO_RENDERER=ffmpeg|shotstack` picks one. When it is unset, ffmpeg is used if installed,
otherwise Shotstack if `SHOTSTACK_API_KEY` is set. When neither is available, the *Short video*
option is disabled in the UI and `POST /api/generations` with `format: "video"` returns 503.

| Renderer | Use when | Cost | Notes |
|---|---|---|---|
| **ffmpeg** (default) | Long-running server, local development | $0 | `FFMPEG_PATH` or `ffmpeg` on `PATH`. Measured: 18.5 s of 1080×1920 in 16 s on one CPU core (12 s on 12 cores), ~0.6 GB memory |
| **Shotstack** | Serverless hosts without ffmpeg | `stage` sandbox free (watermarked); production ≈ $0.30 per rendered minute (≈ $0.10 per 20 s video) | Needs storage that can sign URLs (Supabase). Scene files are published under the generation's `render-*` folder and deleted after the render |
| Canva / Creatomate (not built) | Businesses want to edit the result in a design tool | Canva Autofill is Enterprise-gated | Would receive Sitare's storyboard, copy and pictures through a brand template |

## Architectural consequences

1. **Data model**: no migration (`ContentGeneration.format` is a string). The storyboard gains
   `endCard`, and scenes gain `motion` and `durationSec`. The composition output gains `video`
   (duration, renderer, per-scene placement and measurements). Image posts are unchanged.
2. **Hosting**: the default renderer needs an ffmpeg binary on the server. Vercel functions don't
   ship one. Either use Shotstack (`VIDEO_RENDERER=shotstack`, `SHOTSTACK_API_KEY`, Supabase
   storage) or bundle a static ffmpeg build (e.g. `ffmpeg-static` with `outputFileTracingIncludes`;
   not done and not tested). A whole video takes ~1–3 minutes, mostly waiting on the image model.
   That fits inside `maxDuration` 300 but with less headroom than a post, and a quality-check
   rewrite renders again.
3. **Cost and quota per video** (3–5 scenes, no business photos):
   - **Images**: 3–5 generated pictures, plus redraws when a review fails.
   - **LLM calls**: script and storyboard (2), 0–5 photo choices, one vision review per picture,
     and 1 copy review: about 6–15 calls in total.
   - **Gemini free tier** (~20 requests per model per day): about one video per model per day. Real
     use needs a paid key.
   - **Cloudflare free tier** (~60 images a day): roughly 10 videos a day.
   - **Measured**: $0.01 for three Cloudflare images at list price. The runs used
     `gemini-3.5-flash-lite`, which has no published price, so its calls count as $0.
   - **Estimated LLM cost** (derived, not measured): ~10k input and ~10k output tokens per video,
     mostly thinking. That is ~$0.10 on `gemini-3.5-flash` ($1.50 / $9 per million) and ~$0.02 on
     `gemini-3.1-flash-lite` ($0.25 / $1.50).
4. **Storage**: a 20 s video is 2–8 MB, and generated pictures are kept per scene (so changing the
   words never pays for pictures again). Intermediate files are not kept: ffmpeg works in a temp
   directory, and Shotstack inputs are deleted after the render.
5. **Serving**: the asset file route answers HTTP `Range` requests (206), which browsers need to
   seek in a video, and which Safari needs to play it at all. Supabase-backed files redirect to
   signed URLs, which support ranges.
6. **Regeneration**: *Change the words* re-renders the same pictures with no image cost. The number
   of lines is fixed because scenes are planned per line. A quality-check copy rewrite is told to
   keep the same number of lines, and extra lines are dropped.

## Phases

### ✅ Phase 1 — silent motion video (2026-10-07)
Everything above. Verified offline (`tests/video-pipeline.test.ts`, real ffmpeg render) and with
two live runs (Gemini flash-lite + Cloudflare FLUX.2 klein + ffmpeg):
- **Dental clinic** (17.6 s): every LLM stage ran on the real model, the generated pictures passed
  the vision review on the first draw, and the copy review scored 5/5 on every axis.
- **Bakery with an order deadline** (16.1 s): the deadline became its own scene. This ran on a
  degraded network: one picture fell back to the placeholder, the reviews could not connect (the
  pictures were kept unreviewed), and the first script call hung until the new 90 s LLM timeout
  retried it. The video was still delivered and QC passed.
- **Render**: 11–13 s per video. Cloudflare takes ~25–30 s per image whatever the size, so scenes are
  drawn in parallel.

### Phase 2 — voice, captions, music
- A speech abstraction (`src/lib/ai/speech`) like the LLM and image layers. Gemini TTS is available
  on the current key (`gemini-3.8-flash-tts`), with OpenAI and ElevenLabs as adapters.
- A spoken line per scene in the script, with scene timing taken from the voiceover's length.
- Burned-in captions timed to the voiceover (or to the speech-to-text timestamps).
- Licensed background music with ducking under the voice.
- The timeline gains audio tracks. ffmpeg mixes them with `amix`; Shotstack uses `soundtrack` or audio clips.

### Phase 3 — richer footage and editable output
- Business video clips as scene backgrounds (trimmed and muted). This needs direct-to-storage
  video upload first.
- An AI clip for one hero shot behind a video-generation abstraction (~$0.50 per clip).
- A Canva or Creatomate adapter for editable output; more transitions and text animations.
- Vision review of composed frames (text over a face, awkward crops).

## Testing

`tests/video-pipeline.test.ts`:
- timing stays inside 15–30 s for 2–5 lines;
- the storyboard has one scene per line plus the closing card, with exact text, and copy edits re-time it;
- the ffmpeg filter graph (motion, fades, cross-fade offsets);
- the Shotstack edit (track order, timing, effects), its polling and download, and its failure messages, with `fetch` stubbed;
- renderer selection;
- video QC (length and text-accuracy failures);
- a full offline run that renders a real MP4 (probed for size, codec, pixel format and duration), passes QC, and makes an edit-only version.

The rendering tests are skipped when ffmpeg is not installed.
