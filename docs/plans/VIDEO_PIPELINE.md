# Short video pipeline — plan

| | |
|---|---|
| Status | **Built**: phases 1, 2, 2b, 2c, 3a and 3b shipped; 3c (editable output) not started |
| Lane | C Generation |
| Flag | none (core of `main`); *Short video* is hidden when no renderer is available |
| Updated | 2026-10-19 |
| Related | [GENERATION_PIPELINE](GENERATION_PIPELINE.md) · [VIDEO_EDITOR](VIDEO_EDITOR.md) · [ARCHITECTURE](../reference/ARCHITECTURE.md) · [research/GENERATION_TOOLING](../research/GENERATION_TOOLING.md) · [TESTING](../guides/TESTING.md) (suites `video-*`, `voiceover`, `music`, `frame-review`) |

## Goal

From CLAUDE.md: take **Business Profile + Business Assets + Content Topic** and produce a **publishable,
branded 15–30 second social-media video**, as an asset-first vertical video on the same pipeline as image posts.

## Status

| Phase | What | Status |
|---|---|---|
| 1 | Silent motion video: one scene per line, camera motion, closing brand card, ffmpeg and Shotstack renderers | ✅ 2026-10-07 |
| 2 | Voiceover (Gemini TTS behind `src/lib/ai/speech`), scenes timed to the voice, WebVTT subtitles | ✅ 2026-10-08 |
| 2b | Per-brand voice and background music (ElevenLabs Music, ducked under the voice) | ✅ 2026-10-12 |
| 2c | Vision review of composed frames (warn-only) | ✅ 2026-10-12 |
| 3a | The business's own video clips as scenes | ✅ 2026-10-12 |
| — | Doctor identity and AI mark as timeline layers | ✅ 2026-10-14 |
| 3b | AI clip for one hero shot behind `src/lib/ai/video` (Veo adapter, offline mock; opt-in per video) | ✅ 2026-10-19, Veo unverified live |
| 3c | Canva or Creatomate adapter for editable output; more transitions and text animations | not started (Canva is off for now) |

The manual editor for the owner's own footage is a separate plan: [VIDEO_EDITOR](VIDEO_EDITOR.md).

## Sitare owns the intelligence; renderers are infrastructure

CLAUDE.md treats Canva as design infrastructure, not the intelligence layer. The video path
follows the same split, and the boundary is a single, provider-neutral contract: the
**`VideoTimeline`** (`src/lib/video/types.ts`).

| Concern | Owner | Where |
|---|---|---|
| Words: hook, one line per scene, closing line, CTA, voiceover, caption, hashtags | Sitare (LLM through `runAITask`) | `stages/video-script.ts` |
| Scene plan: what each picture shows, order, camera motion, text position, colours | Sitare (LLM) | `stages/video-storyboard.ts` |
| Pacing: seconds per line from reading speed (or the voiceover's length), 15–30 s total | Sitare (code) | `planVideoTiming`, `timingWithVoice` |
| Speaking the voiceover | **TTS model** behind `src/lib/ai/speech` (Gemini) | `stages/voiceover.ts` |
| Narration track (trim, place, level) and WebVTT subtitles | Sitare (code) | `src/lib/audio/wav.ts`, `src/lib/video/captions.ts` |
| Photo choice: the business's own photos first | Sitare (rules + LLM) | `stages/asset-selection.ts` |
| Pictures no photo can fill | Image model behind `src/lib/ai/image`, checked by Sitare's vision review | `stages/image-generation.ts` |
| Typography, brand colours, logo, contrast, platform safe area | Sitare (composer) | `compose/` (`reel` and `end-card` layouts, overlay mode) |
| Doctor identity, contact and "AI-generated" mark (when the workspace has a compliance ruleset or contact details) | Sitare (composer, from profile data, never a model) | `compose/footer.ts`, `compose/footer-layers.ts`; carried as `VideoTimeline.layers` |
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
  scene, and `voiceover`, one spoken sentence per scene and one for the closing card (about 60
  words in total). Most viewers watch muted, so the on-screen lines carry the message on their
  own; the voiceover says the same, a little fuller. Stage directions, labels, hashtags and emoji
  are stripped from it (`cleanSpoken`), because TTS models read everything aloud.
- **Storyboard**: one `reel` scene per line (the hook first), each with a picture plan, camera
  motion (`zoom-in`, `zoom-out`, `pan-left`, `pan-right`, `none`), text position and colour
  scheme, followed by an `endCard` (logo, business name, closing line, CTA). Text and timing are
  set in code: 1.8 s + 0.3 s per word (the hook gets 0.5 s more), then everything is scaled so the
  video, cross-fades included, lands between 16 and 29 s.
- **Style**: the draft names one look for the whole video (`VIDEO_STYLES` in `schemas.ts`);
  code expands it into a scene layout and a transition, so the pieces always go together and
  nothing else in the pipeline changes. `classic` (`reel` gradient, cross-fade), `card`
  (`reel-card`: text on a solid brand card, cross-fade), `dynamic` (`reel`, slide) and `bold`
  (`reel-card`, wipe). The storyboard stores `template` per scene and `transition` once
  (absent on older storyboards = cross-fade). Renderers map the transition: ffmpeg `xfade`
  (`fade`, `slideleft`, `wipeleft`), Shotstack (`fade`, `slideLeft`, `wipeLeft`). The offline
  draft picks from the tone (urgent → `bold`, witty/inspiring → `dynamic`). A new look is one
  entry in `VIDEO_STYLES`; a new transition is one entry in each renderer's map.
- **Asset selection and image generation** run per scene. One photo is used once per video;
  scenes without a photo are drawn in parallel (`SCENE_CONCURRENCY`) at 1080×1920 and reviewed
  like image posts.
- **Composition** renders each scene's text as a transparent PNG overlay with the same composer as
  posts (the scrim is tuned against that scene's picture). It prepares each picture at 2× size so
  the slow camera moves stay sharp, then builds the timeline and calls `renderVideo`. The MP4 is
  saved as a `generated` asset (`video/mp4`).
- **Voiceover** (during composition, because timing follows it and changed words need new audio):
  - **Speaking.** Every line is spoken by the TTS provider (three at a time) in a voice matched to
    the brand tone. The silence the model adds around each clip is trimmed.
  - **Timing.** Each scene lasts long enough to read its line and to finish speaking before the
    next cross-fade, and the closing card holds a moment after its line.
  - **Track.** The clips are placed on one 24 kHz track and levelled to −16 dBFS RMS (measured −17 LUFS, peaks −2 dBFS). The track
    rides in the timeline as audio: AAC in the MP4, or an audio track on Shotstack.
  - **Subtitles.** WebVTT cues of at most two 42-character lines come from the same timing.
  - **All or nothing.** If any line fails, the video stays silent (a voice that drops out half way
    sounds broken) and QC says why.
- **Facts layers** (compliance and contact; see below): the composition stage builds them from the
  workspace's structured profile with the same `buildFooter` content and `renderFooter` typesetting
  as image posts, so they are never written by a model.
- **Quality check**: copy length per line, exact text per scene, text fit and contrast on every
  frame, the CTA on the closing card, the doctor identity and AI mark where the ruleset requires
  them, 1080×1920, 15–30 s, file size, logo, fonts, the picture
  source and review per scene, the voiceover, and an LLM copy review that reads the lines and the
  narration in order with what each picture shows. With a voiceover, a video over 30 s goes back to
  the script ("shorten the voiceover to about N words"), keeping the pictures.

### Doctor identity and AI mark on video (2026-10-14)

Image posts carry a facts strip (doctor name, qualification, registration number, contact, an
"AI-generated" mark) under the picture. Videos now carry the same facts, as part of the contract:

- **`VideoTimeline.layers`** (`TimelineLayer`: a frame-sized transparent PNG with `startSec`,
  `durationSec`, `fadeSec`) are drawn above every scene and their cross-fades. Both renderers
  implement them: ffmpeg as looped stills overlaid with an `enable` window (and a fade-in), Shotstack
  as image clips on the topmost tracks. Another renderer (Canva, Creatomate) receives the same layers.
- **Two layers**, built by `renderVideoFacts` (`compose/footer-layers.ts`):
  - the **AI mark**, a small filled pill in the top margin above the platform's text area, on screen
    for the whole video, including the cover frame;
  - the **identity and contact strip**, at the foot of the closing card's safe area (just above the
    caption area the platform covers), shown with the card's text (about 3 s). The card is planned
    above it (`reserveBottom` in `planScene`), so the strip never covers the card's text.
- **Switches and content** follow the post: `compliance.doctorFooter` shows the doctor lines
  (practitioners marked "show on posts"), `compliance.aiMark` the mark, and contact details show
  whenever they are filled in. No details, no layers.
- **Hindi** is typeset by sharp/Pango (Satori cannot shape Devanagari), the same path as the post's
  strip, in the workspace's content language.
- **Quality check** (warn-only, like the other advertising checks): `footer_doctor` and
  `footer_ai_mark` use the post's rules (switched off, no doctor, no registration number, mark
  missing), and `footer_duration` warns when the doctor line is on screen for under 2 s. The old
  blanket `footer_video` warning is gone. The composition output records what was carried in
  `video.footer` (flags, strip height, seconds on screen); videos made earlier read as carrying nothing.
- **Choice to revisit:** identity is on the closing card, not on every scene. A frame-long strip
  would sit in the area Reels, Shorts and TikTok cover with their own UI and collide with bottom-placed
  text. If the owner or the rules want the doctor on screen throughout, add a second, smaller layer.

### Quality choices

- The hook is on screen from the first frame (no fade), so the platform's cover frame shows it.
- Text stays inside the Reels/Shorts/TikTok safe area (`REEL_SAFE_AREA`: 260 px top, 480 px
  bottom, 150 px right). On video the scrim is a band that fades out below the text, not a solid block.
- Later scenes transition in over 0.5 s (a cross-fade unless the style says otherwise) and their text fades in once the transition settles.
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
   - **TTS**: one call per scene plus one for the card (4–6). The free tier allows 3 a minute and
     10 a day per project and model: on one key the last lines wait about a minute, and the day
     covers ~2 narrated videos per TTS model (the Lite TTS model is the fallback). Keys from more
     projects add capacity. Once the quota is known to be used up, videos are silent without
     further calls. Speech adds ~10–20 s to composition,
     because it runs while the frames are composed. No published price for `gemini-3.8-flash-tts`
     yet, so it counts as $0.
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

### ✅ Phase 2 — voiceover and subtitles (2026-10-08)
Verification: offline (stubbed voice, real ffmpeg) and live TTS calls, which confirmed the request
and response format. A real TTS clip went through trim, mix, level and render: AAC 48 kHz, −17
LUFS. A full live narrated run could not be completed: the network was timing out and the TTS
quota was used up. That run was delivered silent with the QC warning, as designed.

- A speech abstraction (`src/lib/ai/speech`) like the LLM and image layers, with Gemini TTS
  (`gemini-3.8-flash-tts`). OpenAI or ElevenLabs can be added as providers without touching callers.
  Found while building it:
  - The model reads any instruction aloud ("Say warmly: …" was spoken).
  - It rejects system instructions.
  - So tone comes from the choice of voice, and only the words are sent.
- A spoken line per scene in the script, with scene timing taken from the voiceover's length.
- A narration track in the timeline, supported by both renderers, and WebVTT subtitles
  (downloadable in the result, for YouTube, Facebook and LinkedIn). The picture already shows each
  scene's key line, so captions are not burned in.
- Editing a line makes the narrator say the edited line for that scene.

### ✅ Phase 2b — brand voice and background music (2026-10-12)
- **Per-brand voice:** `Workspace.ttsVoice` (Settings → *Video voice*), passed through
  `SpeechRequest.voice`; precedence brand voice → `TTS_VOICE` → the tone's voice.
- **Music:** a provider layer `src/lib/ai/music/` (ElevenLabs Music for real, a local mock for tests),
  a cached track per tone and length bucket, and `src/lib/audio/music-bed.ts`, which loops the track
  to the video's length, levels it to −26 dBFS RMS, fades its ends, ducks it 14 dB under each spoken
  line (80 ms attack, 350 ms release, held across short pauses) and sums it with the narration. The
  result is still the single audio track both renderers already play, so neither renderer changed.
- Music-only videos are allowed (no voice, music on). A failing music provider never fails the
  video: quality check warns. The composition output records provider, tone, cache hit and licence.
- Tests: `tests/music.test.ts` (mixing maths, provider requests, cache, full offline renders with
  and without music).

### ✅ Phase 2c — vision review of composed frames (2026-10-12)
- `stages/frame-review.ts`: the composition stage builds a still of each scene (its background with the
  typeset overlay on top, via sharp, no ffmpeg) and sends all of them in **one** vision call (fast tier,
  1024 px JPEGs). Findings per scene: text over a face or the main subject, a subject cut off by the
  frame, text hard to read. For an image post the composed post is the one frame.
- Stored as `composition.frameReview`; quality check turns each finding into a **warning**
  (`frame_review_<n>`, pointing at the storyboard for text placement or asset selection for a crop)
  and a single pass line when all frames are fine. Warn-only on purpose: a wrong call from a small
  model must not cost a new render. Promote to failures (with a text-position-only retry that keeps
  the pictures) only if warnings prove too weak.
- Cost: one LLM call per video or post, recorded on the composition stage; runs while the video
  renders. No vision model (offline mock, outage) means no review and no check line.
- Tests: `tests/frame-review.test.ts`.

### ✅ Phase 3a — business video clips as scenes (2026-10-12)
- **Upload:** clips (MP4, MOV, WebM; ≤ 100 MB, 1–60 s) go from the browser straight to storage
  (`StorageBackend.createUploadTarget`: a Supabase signed upload, or a local PUT route in
  development), then `/api/assets/video/complete` verifies, probes (ffprobe, else the browser's
  measurements), saves a poster frame and creates the `video` Asset (`durationSec`, `posterPath`).
- **Selection:** for videos, `isSceneClip` clips (size, ≥ 1 s, a poster) join the candidates; footage
  that would keep less than 40 % of its frame in the 9:16 crop is left out; a clip that lasts the
  whole scene scores higher. A clip the business picked in the generator is used as is.
- **Composition:** the poster stands in for the picture when the scrim and text colours are tuned
  and when the renderer cannot open the clip. `TimelineScene.clip` carries the clip (storage key,
  length, trim start); renderers resolve it with `RenderContext.clipSource` (`mediaSource`: a path
  or signed URL, never loaded into memory).
- **ffmpeg:** per-scene `-ss/-t` input, `fps`, cover scale + crop to the frame, last frame held
  (`tpad`) if the clip is short, cut to the scene's frames, picture only (the clip's sound is never
  mapped). **Shotstack:** a muted `video` asset with `trim`, no camera effect.
- Not done: tone-mapping HDR/10-bit footage, smart trim points (clips start at their beginning),
  live Shotstack verification, an AI clip for one hero shot.
- Tests: `tests/video-upload.test.ts`, `tests/video-clips.test.ts` (real ffmpeg: the clip is on
  screen, its last frame is held, the next scene is a picture, a missing file falls back to the
  still, and a whole video opens with a chosen clip).

### ✅ Phase 3b — AI hero clip (2026-10-19)
- **Abstraction:** `src/lib/ai/video` (`provideHeroClip`), modelled on music: a provider interface, a Veo adapter
  (Gemini API image-to-video, long-running operation) and an offline `mock` (a push-in made with ffmpeg).
  Nothing outside a provider knows prompts, polling or formats.
- **Opt-in twice:** the server names `VIDEO_CLIP_PROVIDER` (a key alone never enables it) and the request sets
  `heroClip` (`POST /api/generations`, videos only). Cost is added to the scene's `costUsd`.
- **Where:** the `image_generation` stage animates the opening scene's finished picture and stores the clip beside
  it (`SceneImage.heroClip`). Composition passes it to the renderer as the scene's existing `TimelineClip`, so
  ffmpeg and Shotstack needed no change and the picture stands in if a renderer cannot open the clip.
- **Failure is quiet:** one attempt (a started clip is billed); on any failure, or when the picture is only the
  offline placeholder, the scene keeps its picture and camera motion and `heroClipError` says why.
- Not done: a generator toggle (the generator is another lane; API only for now), a vision check of the clip, a
  live Veo run, and cost limits per workspace.
- Tests: `tests/video-hero-clip.test.ts`.

### Phase 3c — editable output (not started)
- A Canva or Creatomate adapter for editable output (Canva is off for now); more transitions and text animations.

## Open work

- **Phase 3b follow-ups:** a toggle in the generator, a vision check of the clip, a live Veo run (about $0.50 each)
  and a per-workspace spend limit. **Phase 3c** (editable output) as above.
- **Hosting:** Vercel has no ffmpeg. Use Shotstack, or bundle a static ffmpeg (`ffmpeg-static` with
  `outputFileTracingIncludes`; not done, not tested).
- **Shotstack is not verified live:** the clip instructions and the facts layers are unit-tested only.
- **Clips:** no tone-mapping of HDR or 10-bit footage, no smart trim points (clips start at their beginning).
- **Identity on screen:** the doctor strip is on the closing card only (see *Choice to revisit* above).
- **Per-join transitions and a lighting `look`** are on the timeline for the manual editor; this pipeline does not set them.
- **Quota:** a video uses 3–4× the image and LLM quota of a post; steady use needs paid keys (see *Architectural consequences*).
