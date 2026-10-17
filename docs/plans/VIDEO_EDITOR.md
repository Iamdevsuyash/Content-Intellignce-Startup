# Manual video editor — plan

| | |
|---|---|
| Status | **In progress**: chunks 1–4c built and meme cards with image posts (M1) built; the meme caption and video overlay (M2) and polish remain |
| Flag | `videoEditor` in `src/lib/features.ts` |
| Updated | 2026-10-18 |
| Branch | `editor-memes-tips` (tips and memes), see [Memes and tips: implementation plan](#memes-and-tips-implementation-plan) |
| Related | [VIDEO_PIPELINE](VIDEO_PIPELINE.md) · [API](../reference/API.md) (`POST /api/editor/render`) |

## Goal

A user who has never edited video can cut their own videos and photos into short chunks, fix the
lighting, add a hook, transitions, a meme and a follow-up card, and export an MP4. **No AI reads the
video and no outside API key is needed to edit and export.** The only "context" is what the user types at
upload; meme and tip suggestions are plain keyword and rule matching on it, with no model. The one AI-backed
step is optional: the caption for a meme **image post** comes from the generator's existing caption stage
(with its deterministic mock when there is no key), and the post can be made without it.

## Status

| # | Chunk | Status |
|---|---|---|
| 1 | Seam: `EditPlan` schema (videos, photos, look), plan → timeline, `videoEditor` flag | done (`gen/video-editor-seam`) |
| 2 | Render: per-join transitions and lighting in the ffmpeg renderer, `renderEditPlan`, `POST /api/editor/render` | done (`gen/video-editor-render`) |
| 3a | `/editor` page: entry question, pick or upload videos and photos, context, parts list, Make my video | done (`gen/video-editor-ui`) |
| 3b | Cutting tools: preview, filmstrip, two handles, frame steps, split into chunks | done (`gen/video-editor-cut`) |
| 4a | Light tool (presets, sliders, faithful preview) and the transition picker between parts | done (`gen/video-editor-look`) |
| 4b | Hook and follow-up templates drawn into the video, including the four local-retail hooks (stock drop, sensory demo, local alternative, secret counter); stock and offers typed by the owner, never invented | done |
| 4c | Tips strip: rule-based, saved EN and HI text, no model | done, no model (`editor-memes-tips`, task T) |
| 5 | Memes: cards drawn by us (text cards, drawn formats, the owner's own images), keyword matching, an image post with a caption and a video overlay | M1 done (cards, preview, image post without a caption); M2 (caption, video overlay) planned |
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
   - Still to come: a **Memes** tool (cards suggested from the context; export as an image post with a
     caption, or place the card in the video) and a **tips strip** with short, saved advice that follows
     what the user is doing ("Open with your hook in the first 2 seconds", "No cut for 8 s here"). Tips
     come from saved text and the user's own cut points, not from analysing the picture, and no model.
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

## Memes and tips: implementation plan

Decided on 2026-10-18 (not built yet). Branch `editor-memes-tips`, from `origin/main`.

### Decisions

| Topic | Decision |
|---|---|
| Meme use | **Both**: an image post (with a caption) and a card placed in the video. |
| Meme sources | **A** formats drawn by us ("this vs that", "expectation vs reality", top and bottom caption), **B** the owner's own uploaded image as the background, **C** text cards ("POV:", "Nobody: / Me:"). |
| Famous pictures | **Not shipped** (Drake, Distracted Boyfriend and the like are other people's photos). An owner who uploads one (B) does so on their own responsibility; the editor says so in one line and stores `source: "uploaded"`. Revisit only with a licensed source. |
| Tips | **Rule-based**, saved text in English and Hindi, no model and no network, so they update instantly. |
| Panel images in formats | From the owner's **Brand Assets** or a fresh upload (both). |
| Image post sizes | Standard: square 1080×1080 (1:1), **portrait 1080×1350 (4:5, the default)** and story 1080×1920 (9:16); the other two are folded away. The video overlay is always the video frame. |

### Memes

One drawer, two outputs. A meme card is drawn as a PNG by the same code that draws hooks (`overlay-draw.ts`), so
the preview, the post and the export cannot drift apart.

- **Image post**: the card is composited onto its background (the owner's image, a Brand Asset, a brand colour or
  gradient) at the chosen size and saved as a PNG asset next to its caption.
- **Video overlay**: the same card, frame-sized and transparent, is placed on the output timeline as an overlay
  of kind `meme`, which the render service already reserves.
- **Caption**: made by the generator's own stages, not by a second writer. The editor calls `runScriptStage` for
  the caption and hashtags and `runQualityCheckStage` for the brand and compliance checks, both exported from
  `lib/pipeline/index.ts`. `runGeneration` is **not** used: it creates the image itself, and here the card
  already exists. The caption is editable before saving, the post can be made without it, and offline the mock
  writes it.
- **Library** (`src/lib/editor/meme-templates.ts`, pure, tested): each template has an id, a `kind` (`text`,
  `format`), blanks (at most 4 of 60 characters, like the cards), EN and HI wording around the blanks, keyword
  tags and a `licence` field (`own` for everything we ship). `matchMemes(context)` ranks by plain keyword
  overlap with the upload context and the Business Profile industry; no model.
- **Uploads** reuse the Brand Assets image endpoints and `readAssetBytes`; an uploaded meme background is not
  added to the library. Files are checked to belong to the workspace and to be images, as in `renderEditPlan`.
- **Overlay schema** (additive, in `src/lib/editor/types.ts`): an optional `images` list on an overlay (up to 2
  asset ids, workspace-checked) for panel images and backgrounds. The existing `fields` and `text` carry the
  words.
- **Placement in the video**: the owner picks the playhead and a length (2–3 s by default, 0.5–6 s). Unlike the
  hook and the closing card a meme has no anchor, so `fitOverlays` keeps each meme inside the video after a cut
  by moving it earlier, then shortening it, and drops it with a visible message if it cannot fit. A meme may not
  overlap the hook or the closing card, and a video holds at most 2.
- **Rendering**: `renderEditPlan` draws `meme` overlays like cards and stops listing them in `skippedOverlays`.
  Photo-panel memes load their images server-side only.
- **API**: `POST /api/editor/meme` with two actions, `preview` (read-only, so it works in demo mode) and
  `post` (needs write access; saves the PNG and returns the asset and the caption). Documented in `API.md` when
  built.
- **Where the post lands**: as a `generated` image asset with its caption in the asset description. Whether it
  also appears in generation history is decided in the first PR, defaulting to assets only.

### Tips

`src/lib/editor/tips.ts` (pure, tested) takes the `EditPlan` and returns tips ordered by priority; the strip shows
one at a time. Proposed rules (thresholds are constants, to be reviewed before they ship):

| Rule | Fires when |
|---|---|
| No hook | there is no hook card |
| Late hook | the hook starts after 2 s, or the first part is slow to start |
| Long unchanged shot | a part runs longer than 8 s without a cut |
| No closing card | the video has no follow-up card |
| Long photo | a photo stays on screen longer than 4 s |
| Short video | the finished video is under 7 s |
| Long video | the finished video is over 45 s |
| Heavy transition | a transition takes more than a third of the shorter part |
| Busy memes | memes cover more than a third of the video |

Texts are saved in `en.ts` and `hi.ts` under `editor.tips.*` (Hindi listed for native review). The strip is a
one-line card above the tool tabs with Next tip and Hide; Hide is remembered per browser.

### Tasks

| Task | Content | Size |
|---|---|---|
| M1 | `meme-templates.ts` and `matchMemes`; meme drawing in `overlay-draw.ts` (text cards, formats, uploaded backgrounds, panels); `meme-service.ts`; `/api/editor/meme` `preview`; `memes-panel.tsx` with an image-post export without a caption; `editor.memes.*`; tests | one PR |
| M2 | Caption through the generator's stages; `post` action; `images` on the overlay; `addMeme` and meme handling in `fitOverlays`; `renderEditPlan` draws memes; real ffmpeg test that a meme appears and disappears on time | one PR, after M1 |
| T | `tips.ts`, `tips-strip.tsx`, `editor.tips.*`, a test for each rule and for one-part and photo-only plans | one PR, independent |

M1 and T are independent and run in parallel, each by one agent in its own worktree off `editor-memes-tips`
(`editor-memes-tips-memes`, `editor-memes-tips-tips`). The shared spots are `edit-step.tsx` (one mount line each),
the `editor.*` i18n namespace (each owns its sub-key, English and Hindi in the same PR) and this document
(updated once, at the end, with `API.md`, `MVP_SCOPE.md` and `LIMITATIONS.md`). Each PR stays under about 400
changed lines, runs `npm run check` before it is committed, and adds a deterministic mock wherever AI is used (only
the caption). The upload step's wording ("We never analyse your footage") stays true.

### Risks

- Uploaded memes can carry someone else's picture; the notice and `source` field are the mitigation, not a
  guarantee.
- Meme text in Hindi relies on sharp/Pango shaping, as the cards do; the first PR checks it with a rendered test.
- The caption stages are shared with the generator and have uncommitted edits elsewhere; M2 uses only their
  exported entry points.

## Built: tips strip and meme cards

Built on `editor-memes-tips` (tips `6ab1fd6`, memes `3995b2d`); the combined branch passes `npm run check`
(695 tests). Not yet looked at in a browser.

**Tips** (`src/lib/editor/tips.ts`, `tips-strip.tsx`): `tipsFor(plan)` returns tips in priority order (no hook,
late hook, short video, long video, long shot, long photo, no closing card, heavy transition, busy memes); each
rule gives at most one tip and every comparison is strictly "over" the limit. Thresholds are exported constants
(`LATE_HOOK_SEC` 2, `LONG_SHOT_SEC` 8, `LONG_PHOTO_SEC` 4, `SHORT_VIDEO_SEC` 7, `LONG_VIDEO_SEC` 45,
`HEAVY_TRANSITION_SHARE` and `BUSY_MEMES_SHARE` one third). The strip sits above the tabs, shows one tip with
Next tip and Hide, and Hide is all-or-nothing per browser (`sitare.editor.tips.hidden` in localStorage, no way
to bring it back yet). "First part slow to start" is not a rule because it would mean reading the footage. The
busy-memes tip cannot fire until memes can be placed in the video (M2).

**Memes (M1)**: `meme-templates.ts` (8 text cards: `pov`, `nobody-me`, `me-vs-me`, `when`, `unpopular`, `me-at`,
`fun-fact`, `be-like`; 4 drawn formats: `this-vs-that`, `expectation-reality`, `top-bottom`, `caption-bar`; all
`licence: "own"`; `matchMemes(context, industry?)`; sizes with portrait as the default), `meme-draw.ts`,
`meme-service.ts`, `meme-route.ts` (logic, so tests can inject the flag and access check) with the thin route
`/api/editor/meme`, `meme-client.ts` and the Memes tab (`memes-panel.tsx`, `use-meme-preview.ts`, preview
debounced 400 ms and drawn on the server like the cards). Decisions made while building:

- A card on a flat colour is a PNG; a card over a photo is a JPEG (quality 90), because photographic PNGs are
  several MB. The asset's mime type follows.
- The asset schema has no `source` field, so an uploaded picture is marked with the tag `source:uploaded` and in
  the route's response. Revisit if the asset model gains a field.
- A fresh upload goes through `POST /api/assets` (type `photo`), so it also appears in Brand Assets.
- The Memes tab does not pass the profile industry to `matchMemes` yet (needs a small change in `page.tsx`,
  `editor-studio` and `edit-step`).
- Image posts are saved as assets only, not in generation history (still an open decision). No caption yet (M2).
- The transparent video-frame variant of a card is not drawn yet (M2).

## Review before shipping (flagged)

- **Tip thresholds** above are proposals, and the wording of the nine tips, in English and Hindi.
- **Starter meme content**: the 12 card labels, hints, fixed phrases ("POV:", "Nobody: / Me:", "Unpopular
  opinion:", "Fun fact:", "X be like:", "This / That / VS", "Expectation / Reality"), the placeholder examples and
  the tag keywords that drive suggestions.
- **Hindi** under `editor.tips.*` and `editor.memes.*` is AI-written and needs native review (for example
  "कल्पना कीजिए:" for "POV:", "मेरी अलग राय:", "का हाल:", "बनाम", "उम्मीद / हक़ीक़त", and हुक, क्लोज़िंग कार्ड, मीम).
- **Licence notice** next to Upload: "Only use pictures you own or have the right to use."

## Where things are

- `/editor` (`src/app/(app)/editor/`), listed in the sidebar as **Video Studio** while `videoEditor` is on.
  Without the flag the page is a 404, like the render route.
- `src/components/editor/`: `editor-studio` (the guided flow), `entry-choice`, `media-step`, `context-step`,
  `edit-step` (Cut, Light and Hook & card tabs over the parts list), `cutter`, `use-filmstrip`, `light-panel`,
  `cards-panel`, `use-card-preview`, `memes-panel`, `use-meme-preview`, `tips-strip`, `look-filter`, `parts-list`, `join-picker`. Text lives under `editor.*` in `en.ts` and `hi.ts` (Hindi is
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

- **Memes are not in the video yet** (M2). Hooks and follow-up cards are, and meme cards can be exported as image posts; the render service skips any other overlay and
  reports it in `skippedOverlays` (also when a card's required blank is empty).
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
- **Meme licensing.** Ship only memes we may use: our own text cards and drawn formats (licence `own`). Famous
  meme pictures are not shipped; an uploaded image is the owner's responsibility and is marked `uploaded`. Each
  meme stores its licence or source.
- **Hosting.** The ffmpeg renderer needs an ffmpeg binary on the server (see VIDEO_PIPELINE.md).

## Shared-core change (chunk 4a)

`src/components/ui/slider.tsx` now puts `aria-label` on the thumb (the element with `role="slider"`) instead
of the wrapper, so screen readers and tests can find each slider by name. No other component used the slider,
and its look is unchanged. It is a shared-core change, so the PR review covers it (see [TEAM](../TEAM.md)).
