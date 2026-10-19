# Manual video editor — plan

| | |
|---|---|
| Status | **In progress**: chunks 1–4b and 5 built; tips and polish remain |
| Flag | `videoEditor` in `src/lib/features.ts` |
| Updated | 2026-10-19 |
| Related | [VIDEO_PIPELINE](VIDEO_PIPELINE.md) · [API](../reference/API.md) (`POST /api/editor/render`) |

## Goal

A user who has never edited video can cut their own videos and photos into short chunks, fix the
lighting, add a hook, transitions, a meme and a follow-up card, and export an MP4. **No AI reads the
video and no outside API key is needed.** The only "context" is what the user types at upload; meme and
tip suggestions are plain keyword matching on it.

## Status

| # | Chunk | Status |
|---|---|---|
| 1 | Seam: `EditPlan` schema (videos, photos, look), plan → timeline, `videoEditor` flag | done (`gen/video-editor-seam`) |
| 2 | Render: per-join transitions and lighting in the ffmpeg renderer, `renderEditPlan`, `POST /api/editor/render` | done (`gen/video-editor-render`) |
| 3a | `/editor` page: entry question, pick or upload videos and photos, context, parts list, Make my video | done (`gen/video-editor-ui`) |
| 3b | Cutting tools: preview, filmstrip, two handles, frame steps, split into chunks | done (`gen/video-editor-cut`) |
| 4a | Light tool (presets, sliders, faithful preview) and the transition picker between parts | done (`gen/video-editor-look`) |
| 4b | Hook and follow-up templates drawn into the video, including the four local-retail hooks (stock drop, sensory demo, local alternative, secret counter); stock and offers typed by the owner, never invented | done |
| 4c | Tips strip | not started |
| 5 | Memes: famous Indian meme formats ranked for the business and for what is hot on Indian meme pages this week, captions drawn by us, placed on the video (`feature/editor-memes`) | done, see [Memes](#memes-chunk-5) |
| 6 | Polish: motion and empty states, i18n (`en.ts` and `hi.ts`), docs | not started |

## User flow

1. **Entry question** when the user starts a video: *AI-generated trending video* (the existing
   generator), *my own video*, or *my own photos*.
2. Own video or photos: pick files (videos up to 60 s each) and answer a short **context** box: what it
   is about, plus tags.
3. They land on the **editing page**, which is the product. Minimal, one screen:
   - **Cut** tool: preview on top, **filmstrip timeline** below it. Drag two handles to pick a part; the
     chosen part is stated in a bar above the strip. **Split** cuts the video into small chunks.
   - **Light** tool: one-tap looks (Natural, Brighter, Warm, Punchy, Cool) and brightness, contrast,
     colour and warmth sliders, previewed live. Manual: nothing measures the footage.
   - **Parts list** below the tools: every chunk in order (reorder, remove, photo time on screen), with a
     chip between each pair to pick its transition (cut, fade, slide, wipe, zoom, whip) and its length.
   - **Hook & card** tool: an opening hook (first seconds) and a closing card (last seconds). The owner
     picks a template, types its blanks (what is in stock, the offer) and sees the card drawn exactly as the
     export will draw it, over a frame of the first or last part. Business name, Instagram handle and place
     come from the Business Profile.
   - Still to come: memes suggested from the context, and a **tips strip** with short, saved advice that
     follows what the user is doing ("Open with your hook in the first 2 seconds", "No cut for 8 s here").
     Tips come from saved text and the user's own cut points, not from analysing the picture.
4. Export an MP4.

## Architecture

```
browser editor ──► EditPlan (JSON, Zod)  ──► planToTimeline ──► VideoTimeline ──► ffmpeg renderer ──► MP4
 preview only       src/lib/editor/types.ts    src/lib/editor/plan.ts   src/lib/video
```

- `EditPlan` (`src/lib/editor/types.ts`):
  - `sources`: uploaded videos (with length) and photos.
  - `segments`: kept pieces, each from one source, with an optional `transitionIn` per join. A photo
    piece starts at 0 and stays on screen 0.5–8 s.
  - `look`: lighting sliders, -1..1, applied to the whole video.
  - `overlays`: `hook` | `meme` | `followup`, placed on the output timeline. A card carries `templateId`, the
    owner's typed `fields` (at most 4 blanks of 60 characters) and an `anchor` (`start` or `end`) that keeps
    it at the start or the end of the video when the cut changes.
  - `context`: what the user typed at upload.
  - Checks: videos ≤ 60 s, parts ≥ 0.5 s and inside their source, no transition on the first part, a
    transition shorter than the parts it joins, unique ids, overlays inside the finished video, finished
    video ≤ 60 s.
- `planToTimeline` (`src/lib/editor/plan.ts`) converts a plan to the renderer-neutral `VideoTimeline`. The
  caller supplies each source's storage key and still and a function that draws each overlay, so the
  seam needs no files. Photos become still scenes with a slow zoom; videos become trimmed clip scenes.
- The browser only previews (a `<video>` element, canvas thumbnails, and an SVG colour matrix for the
  lighting, see below). The server renders.

## Rendering

`VideoTimeline` (`src/lib/video/types.ts`) gained two optional, additive fields that old timelines
never set: `TimelineScene.transitionIn` (a join kind and length per scene; no value means a cut) and
`VideoTimeline.look` (brightness, contrast, saturation, warmth). When any scene sets `transitionIn` the
timeline is in per-join mode: ffmpeg uses `xfade` for fades (`fade`, `slide`, `wipe`, `zoom`, `whip`) and
`concat` for cuts, and the length equals `planDuration`. The look is applied to the footage only, before the
layers, so overlays keep their colours. Timelines without `transitionIn` render exactly as before.
`LOOK_SCALE` in the same file sets how strong each slider is, for the renderer and the preview alike.

`renderEditPlan` (`src/lib/editor/render.ts`) checks every file belongs to the workspace, is the right kind
and is long enough, prepares stills (photos at 1.5× the frame so the slow zoom stays sharp), renders and
saves a `generated` MP4 asset. Tests: `tests/editor-render.test.ts` (graph maths, plus real renders that read
pixels) and `tests/editor-service.test.ts`.

## Hook and follow-up cards

Templates are a few words with blanks (`src/lib/editor/templates.ts`, pure). The words around the blanks are
fixed per language (English and Hindi, from the brand's language); stock counts, items and offers are only what
the owner typed. A card with an empty required blank is not drawn, and a count left empty means no stock claim.

| Template | Kind | Blanks (required first) | Says |
|---|---|---|---|
| `hook-text` | hook | line | the owner's line |
| `hook-stock-drop` | hook | item, count? | "Just in: {item}" and, if a count is typed, "Only {count} left" |
| `hook-sensory` | hook | item, detail? | "Wait for it…" over "{item} · {detail}" |
| `hook-local-alternative` | hook | item | "No need to go far", "{item} is right here in {place}" |
| `hook-secret-counter` | hook | item | "Our secret counter", "Ask for {item}" |
| `followup-follow` | follow-up | line? | "Follow @handle" (the name if there is no handle) |
| `followup-visit` | follow-up | line? | "Visit {name}", place and the owner's timings |
| `followup-offer` | follow-up | offer, until? | the owner's offer, "Till {until}" |

- `overlays.ts` places the cards: the hook from the first frame (it doubles as the cover), the closing card
  ending with the video, 3 s by default and at most 6 s. `setCard` replaces a card of the same kind, and
  `fitOverlays` re-places both after every cut so the plan always passes validation.
- `overlay-draw.ts` draws a card as a frame-sized transparent PNG: a dark tint of the brand colour behind
  the words, the accent as a bar, text typeset by sharp/Pango (shapes Hindi, falls back to the system font if
  a brand font cannot load). The hook sits below the top 15 % and the closing card above the bottom 24 %, clear
  of the platform's buttons. `overlay-service.ts` joins the words, the profile and the drawing, and
  `renderEditPlan` lays the cards over the footage as timeline layers (above the lighting, which keeps their colours).
- `POST /api/editor/overlay` draws one card with the same code for the editor's preview, so the preview and
  the export cannot drift apart. Read-only, so it works in demo mode too.
- Tests: `tests/editor-templates.test.ts` (words, required blanks, placement), `tests/editor-overlay-draw.test.ts`
  (PNG layout, Hindi, a real ffmpeg render that checks the cards appear and disappear on time).

## Lighting preview

The preview has to show what the export will look like. `lookMatrix` (`src/lib/editor/looks.ts`) restates
the renderer's ffmpeg filters as one 4×5 colour matrix:

- `eq` works on limited-range BT.709 luma (a raw-level lookup table) and scales chroma for saturation. In
  display RGB that is "add the luma change to every channel" plus "move each channel towards or away from its
  luma".
- `colorbalance` with the same shift in shadows, midtones and highlights moves red and blue by 70 % of the
  shift at every brightness.

The browser applies the matrix with an SVG `feColorMatrix` filter (`look-filter.tsx`) on the preview video, the
cutter and its frames. Measured:

- **Model vs export:** `tests/editor-look-fidelity.test.ts` renders swatches with real ffmpeg under every
  preset and every slider at ±1. Mean error 4.3 levels of 255, worst 12 (a saturated blue with every slider
  moved, where limited-range chroma clips). The rest is ffmpeg's integer `eq` path and its colour conversions,
  which differ slightly between CPUs, so the test allows mean ≤ 5 and worst ≤ 12.
- **Browser vs model:** in headless Edge the preview showed exactly the model's colours (error 0).

## Where things are

- `/editor` (`src/app/(app)/editor/`), listed in the sidebar as **Video Studio** while `videoEditor` is on.
  Without the flag the page is a 404, like the render route.
- `src/components/editor/`: `editor-studio` (the guided flow), `entry-choice`, `media-step`, `context-step`,
  `edit-step` (Cut, Light and Hook & card tabs over the parts list), `cutter`, `use-filmstrip`, `light-panel`,
  `cards-panel`, `use-card-preview`, `look-filter`, `parts-list`, `join-picker`. Text lives under `editor.*` in `en.ts` and `hi.ts` (Hindi is
  listed for native review).
- The first card, *AI-made trending video*, links to `/generator?contentType=video`, so the existing
  generator is untouched.
- `src/lib/editor/`: `default-plan.ts` (starting plan, reorder, remove, photo time), `cut.ts` (range, split,
  frame steps, filmstrip timing, transitions: `setJoin`, `joinRoom`), `looks.ts` (presets, sliders, preview
  matrix), `client.ts` (posts the plan to `/api/editor/render`). All pure except `client.ts`, and tested.
- Uploads reuse the Brand Assets endpoints, so a video over 60 s is refused until the upload limit is raised (see *One-minute limit* below).
- **Cutter**: select a video part with the scissors button and a preview, a frame strip and two handles
  appear. Drag a handle, or focus it and use the arrow keys (0.1 s, Shift 1 s, Alt one frame). Back and
  forward buttons step one frame, Play plays only the kept part, and **Split here** cuts the part into two
  chunks at the playhead (the second follows with a hard cut; every chunk of the same video stays outlined on
  the strip). Pieces shorter than 0.5 s and anything that would pass 60 s are refused.
- The strip's thumbnails are made in the browser (`use-filmstrip.ts`: a hidden video seeks and a canvas
  grabs frames). If the browser cannot read frames (storage without CORS headers) the strip shows a message
  and the handles still work.
- **Transitions**: the chip between two parts opens a small picker. A transition can be at most half the
  shorter of its two parts (and 1 s); every part is at least 0.5 s, so there is always room for 0.25 s.
  Choosing Cut removes it. The finished video is shorter by each transition's overlap.
- Verified in headless Edge with a generated test video (temporary harnesses, not in the repo): the cutter
  (14 checks: thumbnails, both handles, keyboard, handles cannot cross, frame steps, playing the selection,
  click to seek, split, refused sliver) and the light and transition tools (17 checks: presets, preview
  colours, sliders by keyboard, reset, picking transitions and lengths, removing them). No console errors,
  no horizontal scroll at 390 px.
- Verified signed in (2026-10-17, headless Chromium against the dev server, real Supabase Auth and Storage,
  a throwaway user and workspace that were deleted afterwards): sign in with email and password, upload a
  video (direct to storage, then `/api/assets/video/complete`) and a photo, choose both, Make my video.
  Three runs passed; the finished file was 1080×1920 H.264, 9 s for a 6 s clip plus a 3 s photo. On the very
  first run `/api/assets/video/complete` answered 500 once (cause not captured) and did not recur in the next
  three runs. Not covered: a viewer-role account (the routes refuse it in code, `requireWrite`) and the
  phone layout while signed in.

## Open work

- **Memes are captions only.** The editor draws a caption strip; it does not place a meme's picture, GIF or
  sticker (see [Memes](#memes-chunk-5) for why). The render service still skips an overlay whose card cannot be
  drawn (an empty blank or caption) and reports it in `skippedOverlays`.
- **No facts strip.** The generator adds the doctor and contact strip that regulated businesses must show;
  the editor does not, because the footage is the owner's own. A clinic should add a follow-up card with its
  details until this is decided.
- **Hindi wording** of the templates and the editor's other new text is listed for native review.
- **Transitions are not previewed.** The picker names them; the finished video shows them.
- **Renders run inside the request.** `POST /api/editor/render` is synchronous (`maxDuration` 300, about a
  minute for a minute of footage on one core). Move it to a job like generations if renders get longer or
  the host's request limit is lower.
- **ffmpeg only.** Shotstack ignores per-join kinds and the look, so the editor refuses to render without
  ffmpeg (503).
- **Source audio** is not used, as with clip scenes today.
- **One-minute limit.** Uploaded clips are capped at 60 s (`MAX_CLIP_SEC`), so the editor uses the
  same limit for a source video and for the finished video (`EDITOR_MAX_SEC`); a test keeps the two equal.
  Raising the editor's limit later needs the upload limit raised first (an optional length argument on
  `validateVideoMeta`).
- **Entry question** is on `/editor`; its AI card links to the generator. Asking it inside the generator
  itself (`app/(app)/generator`) needs agreement from whoever is working on the generator.
- **Meme licensing.** Ship only what we may use: our own captions and cards. A scraped post is a signal with a
  link, never material (see [Memes](#memes-chunk-5)).
- **Hosting.** The ffmpeg renderer needs an ffmpeg binary on the server (see VIDEO_PIPELINE.md).

## Memes (chunk 5)

The owner opens the **Memes** tab, optionally types what the caption is about (a product or service), and sees
up to eight famous Indian meme *formats* ranked for the business, each with two ready captions in the business's
language. Picking one draws the caption on the frame exactly as the export will; the owner can edit the words,
choose when it appears and how long it stays, or remove it. One meme per video (overlay id `meme`).

**What is scraped, and what is not.** `src/lib/editor/memes/trending.ts` reads the weekly top feed of four Indian
meme communities on Reddit (`IndianDankMemes`, `indiameme`, `IndianMeyMeys`, `BollywoodMemes`; public Atom, no key).
Only each post's **title, link and rank** are kept. Titles lift a format whose keywords they contain ("Baburao",
"Jethalal", "Shark Tank"…) and are shown with a link as the evidence ("Seen on r/IndianDankMemes"), plus a short
"top this week" strip for inspiration. The picture and text of a post are never copied, stored or put on a video:
they belong to their authors, and Reddit's and the original shows' rights apply. The caption on the video is
ours, in a white strip we draw (`drawMemeCard`), in the common reel-meme layout.

**Ranking** (`recommend.ts`, pure and tested): a format made for the business's industry scores 4 plus a bonus
that is larger the fewer industries it lists; a format for everyone scores 1.5; each word from the owner's
description, tags or business name that the format lists as a good fit adds 1 (up to 3, whole words only); hot
posts add up to 3 (a top rank counts most, several mentions add up, capped so heat cannot outrank fit). The
catalogue is `catalogue.ts`: one entry per format with its industries, keywords, fit words and captions in
English and Hindi. A `{item}` blank is filled with what the owner typed, else with the business name; nothing
is invented.

**Safety.** Titles pass the trend engine's brand-safety filter (`trends/safety.ts`: politics, crime, tragedy,
adult, religion…) and a meme-specific one (slurs, rude gestures, culture-war slang) before they are kept. The
captions are short, in everyday words, and avoid politics, religion, caste and real people's looks; the owner is
told to check a joke suits their customers.

**Rate limits.** Reddit allows an anonymous client about one request a minute. Each community is cached on its
own for 3 hours; a refresh visits the stale ones oldest first, stops at the first 429, and the next visit (after
90 s) carries on, so all four fill in over a few visits. Posts from the last 24 hours of cache are served while
Reddit is unavailable. With nothing readable (offline, blocked, `EDITOR_MEMES_SCRAPE_DISABLED=true`) the list is
ranked by business fit alone and the panel says so. Live check: `npx tsx scripts/memes-live.ts`.

**Not done.** Hindi captions and panel text are for native review (listed under `editor` in
`HI_NEEDS_NATIVE_REVIEW`); the catalogue has 17 formats and needs a native-speaker pass for fit and taste;
formats are not yet learned from performance (Lane D's feedback loop could rank them by what the business's
posts earned); a format's picture or sound is not offered (needs licensed or CC0 clips).

## Shared-core change (chunk 4a)

`src/components/ui/slider.tsx` now puts `aria-label` on the thumb (the element with `role="slider"`) instead
of the wrapper, so screen readers and tests can find each slider by name. No other component used the slider,
and its look is unchanged. It is a shared-core change, so the PR review covers it (see [TEAM](../TEAM.md)).
