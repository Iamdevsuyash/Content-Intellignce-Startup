# Manual video editor — plan

| | |
|---|---|
| Status | **Built**: chunks 1–6 (tips, meme cards, image posts with a caption, memes in the video, live preview and timeline, polish); open work below |
| Flag | `videoEditor` in `src/lib/features.ts` |
| Updated | 2026-10-19 |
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
| 5 | Memes: cards drawn by us (text cards, drawn formats, the owner's own images), keyword matching, an image post with a caption and a video overlay | done: M1 (cards, preview, image post) and M2 (caption, memes in the video) |
| 6a | Live preview and timeline: the whole edit plays in the browser (parts, light, photo zoom, transitions, cards, memes); a timeline shows what comes when; tools work on what is picked there; trimming is its own screen | done (see [Live preview and timeline](#live-preview-and-timeline)) |
| 6 | Polish: motion and empty states, i18n (`en.ts` and `hi.ts`), docs | done 2026-10-19 (`feature/video-editor-polish-and-hero-clip`); see *Polish* below |

## User flow

1. **Entry question** when the user starts a video: *AI-generated trending video* (the existing
   generator), *my own video*, or *my own photos*.
2. Own video or photos: pick files (videos up to 60 s each) and answer a short **context** box: what it
   is about, plus tags.
3. They land on the **editing page**, which is the product. Minimal, one screen. The aim is a simple post with a
   little manual effort, not a full editor:
   - **Player** (left on a computer, on top on a phone): the finished video plays exactly as it will come out, in
     order, with the lighting, the photo zoom, the transitions, the hook, the memes and the closing card. Tap the
     picture or Play.
   - **Timeline** beside it: the words and memes on top where they show (Hook, Meme, Closing card), every part
     below in order and to scale, and the playhead. Drag along it to look through; tap a part to work on it, tap a
     card to change it.
   - **Tools** under the timeline, one tab each:
     - **Part N** (the part picked on the timeline): *Trim or split* for a video, time on screen for a photo, how
       it starts (cut, fade, slide, wipe, zoom, whip and its length), Move earlier, Move later, Remove.
     - **Trim** is its own screen: preview on top, **filmstrip** below it with two handles for the part to keep,
       frame steps, **Split here**; **Done** goes back to the video.
     - **Light**: one-tap looks (Natural, Brighter, Warm, Punchy, Cool) and brightness, contrast, colour and
       warmth sliders, seen live in the player. Manual: nothing measures the footage.
     - **Hook & card**: an opening hook (first seconds) and a closing card (last seconds). The owner picks a
       template and types its blanks (what is in stock, the offer); the player jumps to the card and shows it
       exactly as the export will draw it. Business name, Instagram handle and place come from the Business Profile.
     - **Memes**: one tap, *Add a meme at 0:04.5*, puts a ready meme where the player is: the best-matching card
       with ready-made words. From then on every change shows in the player at once: the words, the card style
       (picked from small drawn copies), a photo, and when it shows (drag it on the timeline, drag its ends, or
       *Start at* the playhead, *Shorter*, *Longer*). Up to 2 memes. *Also make it an image post* is folded away.
   - **Tips strip** above it with short, saved advice that follows what the user is doing ("Open with your hook
     in the first 2 seconds", "No cut for 8 s here"). Tips come from saved text and the user's own cut points, not
     from analysing the picture, and no model.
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
- The browser only previews (the live player, canvas thumbnails, and an SVG colour matrix for the lighting,
  see below and [Live preview and timeline](#live-preview-and-timeline)). The server renders.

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

The browser applies the matrix with an SVG `feColorMatrix` filter (`look-filter.tsx`) on the player's footage (not
its cards, as in the export), the cutter and its frames. Measured:

- **Model vs export:** `tests/editor-look-fidelity.test.ts` renders swatches with real ffmpeg under every
  preset and every slider at ±1. Mean error 4.3 levels of 255, worst 12 (a saturated blue with every slider
  moved, where limited-range chroma clips). The rest is ffmpeg's integer `eq` path and its colour conversions,
  which differ slightly between CPUs, so the test allows mean ≤ 5 and worst ≤ 12.
- **Browser vs model:** in headless Edge the preview showed exactly the model's colours (error 0).

## Memes and tips: implementation plan

Decided on 2026-10-18; built the same day (see [Built](#built-tips-strip-and-meme-cards)). Branch `editor-memes-tips`, from `origin/main`.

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
(`editor-memes-tips-memes`, `editor-memes-tips-tips`); M2 followed on the combined branch. The shared spots are `edit-step.tsx` (one mount line each),
the `editor.*` i18n namespace (each owns its sub-key, English and Hindi in the same PR) and this document
(updated once, at the end, with `API.md`, `MVP_SCOPE.md` and `LIMITATIONS.md`). Each PR stays under about 400
changed lines, runs `npm run check` before it is committed, and adds a deterministic mock wherever AI is used (only
the caption). The upload step's wording ("We never analyse your footage") stays true.

### Risks

- Uploaded memes can carry someone else's picture; the notice and `source` field are the mitigation, not a
  guarantee.
- Meme text in Hindi relies on sharp/Pango shaping, as the cards do; the first PR checks it with a rendered test.
- The caption stage is shared with the generator; M2 uses only its exported entry points (`runScriptStage`,
  `languageComplianceChecks`). A change to the script prompt changes meme captions too.

## Built: tips strip and meme cards

Built on `editor-memes-tips` (tips `6ab1fd6`, memes `3995b2d`, memes in the video and caption M2); the branch passes
`npm run check` (735 tests). The M2 Memes tab was driven in headless Chromium against a fixture (desktop and 390 px:
add, second meme placed around the first, third refused, remove, caption written and shown, no horizontal scroll, no
console errors). The tips strip has not been looked at in a browser.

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
- Image posts are saved as assets only, not in generation history (still an open decision).

**Memes, M2** (`meme-caption.ts`, `overlays.ts`, `meme-draw.ts`, `render.ts`). Where this differs from the plan above:

- **Caption is its own action.** The plan had `post` return the caption; the owner has to edit it *before* saving, so
  `POST /api/editor/meme` has a third action, `caption`, and `post` takes the caption the owner kept. `caption` calls
  `runScriptStage` (the mock offline) and checks the text with `languageComplianceChecks`, which this PR exports from
  `lib/pipeline/index.ts` (one added export, the only shared-core edit). **`runQualityCheckStage` is not used**: it
  needs a composed post (storyboard, selection, images, composition) that a meme does not have. The checks only warn,
  as in the generator, and a warning triggers one retry with the findings as feedback. Both `caption` and `post` need
  write access (the caption spends AI quota); the preview stays read-only.
- **Caption storage.** The asset description is capped at 500 characters, so it holds the typed words (120 at most) and
  the caption cut to fit; the full caption is in the response and shown to the owner with a Copy button.
- **Video overlay** (replaced on 2026-10-20: a meme is now a part of its own, drawn by `drawMemeScene`; see
  [Memes between the clips](#memes-between-the-clips-and-simple-joins)). `drawMemeOverlay` drew the same portrait card as the post, scales it to 920 px wide, rounds its
  corners and sets it on a transparent 1080×1920 frame at y 300–1450, clear of the platform's buttons (the hook sits at
  300 too). It always uses the brand gradient (no solid/background choice in the video). `overlay.images` holds the
  owner's pictures; `drawMemeFrame` reads them server-side and refuses a picture from another workspace or a
  non-image, and `renderEditPlan` turns that into a 404/422 message. Memes are no longer in `skippedOverlays` unless a
  blank is empty.
- **Plan rules** (replaced on 2026-10-20 with the overlay memes; schema and `fitOverlaysReport`): at most 2 memes; a meme may not overlap the hook, the closing
  card or another meme. After a cut a meme keeps its place if it can, otherwise moves to the nearest free gap, then
  shortens into the biggest gap, then is dropped; the editor shows "A meme no longer fits after your cut and was
  removed." `addMeme` does the same when the owner's spot is taken (so the start shown in the list can differ from the
  slider) and refuses a third meme, an empty blank, or a video with no free half second.
- **Placement UI.** Replaced on 2026-10-18 by the in-place meme editor (see [Memes, made simple](#memes-made-simple)).

## Live preview and timeline

Built 2026-10-18 on `editor-memes-tips`, after the owner asked for the video to play while editing, an easier flow,
and to see what comes first and second. The goal stays a simple post, not a full editor.

- **Timing** (`src/lib/editor/preview.ts`, pure, tested in `tests/editor-preview.test.ts`): `partSpans(plan)` puts
  every part on the finished video with the renderer's maths (a non-cut join overlaps the end of the part before it
  by its length, so the last part ends at `planDuration`); `frameAt(spans, t)` says which part is on top, which second
  of its own video shows, how far through a photo is (for the zoom) and, during a transition, the part being left and
  the progress; `overlaysAt` lists the cards on screen. `PHOTO_ZOOM` equals the renderer's `MOTION_ZOOM` (a test keeps
  them equal).
- **Clock** (`use-playback.ts`): one clock per editing screen, in seconds of the finished video, outside React state
  (`useSyncExternalStore`) so only the player, the playhead and the time redraw while it plays. It is the master: it
  stands still while the video on screen loads (at most 2.5 s, so it never stalls for good) and stops at the end.
- **Player** (`preview-player.tsx`): one muted `<video>` per source file (the export has no sound either), slaved to the
  clock (moved back when it drifts over 0.3 s; a paused video seeks to the latest wish when a seek lands late). The
  next part's video waits ready at its first frame. Photos zoom from the centre as in the export. Transitions are CSS
  versions of ffmpeg's `fade`, `slideleft`, `wipeleft`, `zoomin` and `smoothleft`, close enough to judge, with the
  same timing as the export. When two chunks of one video meet with a transition, the last frame of the first is
  copied to a canvas and shown underneath, since one video element cannot be at two times. The lighting filter is on
  the footage layer only; the cards and memes sit above it.
- **Cards in the player** (`use-overlay-images.ts`): every hook, closing card and meme in the plan is drawn by the
  server with the render's own code (`POST /api/editor/overlay` for cards, frame-sized and transparent;
  `POST /api/editor/meme` with `action: "frame"` for memes, a full frame of their own; both read-only so they work in
  demo mode), so the player shows exactly what the MP4 will have. Keyed by what the card looks like, so moving or
  lengthening one draws nothing.
- **Timeline** (`story-timeline.tsx`): the cards row (Hook, Closing card) and the parts row (thumbnails, number,
  length; a meme is a part with its picture) to scale, with a band and the transition's icon where two parts join
  (their blocks meet halfway through it), and the playhead. A press seeks, a drag scrubs (captured only after 4 px, so a tap still reaches the
  part or card), arrow keys on the time row move 0.5 s (Shift 2 s), Home and End jump.
- **Panels**: `part-panel.tsx` replaces the parts list; the Light and Hook & card tabs lost their own small previews
  (the player shows both); the Memes tab was rebuilt (below).
- Verified in headless Chromium (2026-10-18) against a temporary fixture page with WebM test clips that show their own
  timestamp, served through the DevTools protocol with range requests: the frame at set times (a same-video fade, a
  photo with a wipe and the meme on top, a slide, the closing card) matched the maths (source seconds, opacity, clip and
  slide offsets, zoom); 2 s of playback put the video at 3.02 s for an expected 3.0; the next part's video waited at
  its first frame; tapping a part, the meme pill, dragging, Trim and Done; 1280 px, 390 px and a 390×844 phone, no
  horizontal scroll, no console errors. H.264 playback was not checked (the headless browser here has no H.264); the
  real uploads are MP4.

## Memes, made simple

Rebuilt on 2026-10-18 after the owner said making a meme and putting it in the video was too complex and gave too
little control. The first version was form-first: pick a card, type, set two abstract sliders, press Add, and only
then see it in the video. Now the meme lives in the video from the first tap and is edited in place:

- **Add**: *Add a meme* adds the best-matching card not used yet (`matchMemes`) with ready-made words (`starterFields`,
  `editor.memes.d.*`) where the owner chose (see "Memes between the clips" below; this first version laid it over the
  footage at the playhead). It is complete at once, so it shows in the player straight away. The starter words are neutral ("you
  finally found a place that gets it right", "Our regulars / the usual, please") so they fit any small business; the
  owner types over them. Changing the card style carries the owner's own first line over to the new card.
- **Edit in place** (`memes-panel.tsx`): Words, Card style, Your photo, When it shows, Remove. Each change goes into the
  plan (`updateMeme`), and the player, kept on the meme, redraws it (`use-overlay-images.ts`). An emptied blank is
  allowed while typing; the meme is then not drawn and the panel says "Type the words to see your meme in the video".
- **Card style** shows each card drawn small with its ready words in the brand's colours (`use-meme-thumbs.ts`,
  `POST /api/editor/meme` `preview` with `thumb: true`, 270 px wide, at most 4 drawn at once, kept for the page's
  life), so the owner picks by look, not by name.
- **Timing**: replaced on 2026-10-20 by parts of their own (below). The drag-on-the-timeline timing of this version
  (`moveMeme`, `resizeMeme`) is gone with the overlay memes.
- **Image post** (`meme-post.tsx`): the same meme as a post (size, background, caption written on request, save), in a
  fold that draws nothing until it is opened.
- Verified in headless Chromium against a temporary fixture (1280 px and 390 px): Add at 0:05.0 gave a POV card with
  ready words at 5–7.5 s, drawn in the player; typing and a style change redrew it; all 12 style copies drew; Longer,
  Shorter, a drag of the middle (+1.1 s) and of the end, *Start at* the playhead, and the image-post fold all worked;
  no horizontal scroll, no console errors.

## Memes between the clips, and simple joins

Built 2026-10-20 on `editor-meme-between-clips` after the owner said the meme took the place of the video frame: it
was a card laid over the footage, so what they filmed disappeared under it. They wanted to choose a place, have the
meme fit between two clips without overlapping them, and an edit as simple as WhatsApp's status editor: cut a long
clip, join two clips with a good transition, and see what each part does.

- **A meme is a part of its own** (`types.ts`, `meme-parts.ts`, pure, tested in `tests/editor-memes-video.test.ts`
  and `tests/editor-memes-edit.test.ts`). A third kind of source, `{ kind: "meme", templateId, fields, images }`,
  played by a segment from 0 for 1–6 s (2.5 s at first), at most two per video, each shown once. It is no longer an
  overlay (`OVERLAY_KINDS` is the hook and the closing card). Adding one moves every part after it later; nothing
  filmed is cut away or covered.
- **Where it goes**: the Memes tab offers each gap (*Between 1 and 2*…) and the player's spot (*At 0:04.5: cuts part 2
  in two*). `spotAt` cuts a video part in two at the playhead when both halves keep at least `SNAP_SEC` (0.4 s) and
  `MIN_SEGMENT_SEC`; nearer an end, or on a photo or a meme, it uses the nearer gap. So a single clip can still get a
  meme "between two clips". `insertMeme` refuses an unknown card, an empty blank and a third meme, and shortens a meme
  that does not fit before the 60 s limit to what is left (refusing below 1 s).
- **Joins**: a new edit joins each change of file with a 0.4 s fade (`DEFAULT_JOIN`, shorter when a part is too short;
  the last part is trimmed with the overlap counted, so the limit is still reached exactly). A meme comes in and goes
  out in the video's own style (`houseJoin`: the kind most changes of shot use, a fade on a tie or with one shot; a
  clip that was only split is not a style). *Transitions* under the timeline sets every change of shot at once
  (`setAllJoins`, `join-style.tsx`); a split clip keeps its hard cut. Moving or removing a meme re-joins the parts
  around it in that style (`moveMemePart`, `removeMemePart`).
- **The cards keep off the memes**: the hook and the closing card are hidden while a meme part is on screen, in the
  player (`overlaysAt` with the spans) and in the export (`planToTimeline` cuts the layer around each meme,
  `visibleStretches`), since a meme sits alone on screen. They are still re-placed at the start and the end
  (`fitOverlays`).
- **Drawing** (`drawMemeScene`): the portrait card in the safe area (920 px wide from 300 px down, as before), over a
  blurred and dimmed copy of itself, as an opaque 1080×1920 JPEG: a scene of its own, not a transparent layer. The
  render draws each meme first (`render.ts`) and stops with "Part N is a meme without its words" for an empty one; the
  editor disables *Make my video* until every meme has its words.
- **Simple editing, part by part**: under the player, *Cut here* cuts the clip on screen at the playhead and *Play part
  N* plays that part alone, with the transition into it, and stops at its end (`PlaybackClock.playRange`). A line under
  the player says which part is on screen and, during a transition, which one (*Part 2 of 4 · Meme*, *Fade into part
  3*). Tapping a meme on the timeline opens it in the Memes tab; the part tools get *Play this part*.
- Verified in headless Edge (2026-10-20) against a temporary page mounting the real `EditStep` with two H.264 clips
  served by the test: 25 checks passed, covering the default fade, adding a meme into the gap (three parts, fades
  both sides, drawn by the server as a JPEG and shown in the player only while it is on screen), the part-by-part line,
  one tap to Slide, *Cut here* at 3 s (0–3 and 3–6 kept), *Play part 1* stopping at 0:03.0, a second meme at the
  playhead cutting part 1 in two, the two-meme limit, removing a meme (the clips join again in Slide), *Longer* and
  *Move later*. A real ffmpeg render (test) plays all of a red clip, then the meme on its own, then all of a green clip,
  at the 8 s the plan promises. Not checked: signed-in upload and export in a browser (sign-in needs Supabase here).

## Famous Indian memes (trending suggestions)

An add-on to the meme cards above, on `feature/editor-memes`. In the Memes tab, *Famous Indian memes for your
business* (folded away until opened) lists up to eight famous Indian meme **formats** ranked for the business, each
with two ready captions in the business's language. *Add to my video* puts a caption in the video, where the owner
chose above, on the existing **Picture with a caption** card (`caption-bar`, no photo; the owner can then change the
words, the card style, add a photo or move it in the meme editor below, like any other meme). The panel code is `trending-memes.tsx`; the
card, the drawing and the limit of two memes are unchanged.

**What is scraped, and what is not.** `src/lib/editor/memes/trending.ts` reads the weekly top feed of four Indian
meme communities on Reddit (`IndianDankMemes`, `indiameme`, `IndianMeyMeys`, `BollywoodMemes`; public Atom, no key).
Only each post's **title, link and rank** are kept. A title lifts a format whose keywords it contains ("Baburao",
"Jethalal", "Shark Tank"…) and is shown with a link as the evidence ("Seen on r/IndianDankMemes"), plus a short
"top this week" list for inspiration. The picture and text of a post are never copied, stored or put on a video:
they belong to their authors. This keeps to the rule above: no famous meme picture and no third-party image is
shipped; every caption is ours (`catalogue.ts`).

**Ranking** (`recommend.ts`, pure and tested): a format made for the business's industry scores 4 plus a bonus that
is larger the fewer industries it lists; a format for everyone scores 1.5; each whole word from the owner's
description, tags or business name that the format lists as a good fit adds 1 (up to 3); hot posts add up to 3 (a
top rank counts most, several mentions add up, capped so heat cannot outrank fit). The catalogue has 18 formats,
each with its industries, keywords, fit words and captions in English and Hindi. A `{item}` blank is filled with
what the owner types (at most 20 characters), else the business name; nothing is invented. Captions are at most 60
characters, the size of a card blank (`FIELD_MAX_CHARS`); a test checks every caption in both languages.

**Safety.** Titles pass the trend engine's brand-safety filter (`trends/safety.ts`: politics, crime, tragedy,
adult, religion…) and a meme-specific one (slurs, rude gestures, culture-war slang) before they are kept. Captions
avoid politics, religion, caste and real people's looks; the panel tells the owner to check a joke suits their
customers.

**Rate limits.** Reddit allows an anonymous client about one request a minute. Each community is cached on its own
for 3 hours; a refresh visits the stale ones oldest first, stops at the first 429, and the next visit (after 90 s)
carries on, so all four fill in over a few visits. Posts from the last 24 hours of cache are served while Reddit
is unavailable. With nothing readable (offline, blocked, `EDITOR_MEMES_SCRAPE_DISABLED=true`) the list is ranked by
business fit alone and the panel says so. Live check: `npx tsx scripts/memes-live.ts`.

**The famous picture** (added 2026-10-20 on `editor-meme-faces`, after the owner said a suggestion with only its
dialogue did not land: a meme is recognised by its face). Each format with one famous frame has a search in the
catalogue (`faceQuery`, null for everyday formats like "Monday vs weekend"). When the suggestions open,
`memes/faces.ts` looks each format up on Bing Images (public results page, no key, `adlt=strict`, one search at a
time 0.5 s apart, cached a day per format, 10 min back-off after a failure, never throws) and keeps up to four
pictures whose title names the format (its keywords), passes the brand-safety and meme filters (slurs, also
starred out), and does not come from a shop, a stock library, a video thumbnail or a Pinterest re-host; meme-template
sites (humornama, indianmemetemplates, imgflip, scrolldroll, getmemetemplates) rank first. The dialogue is taken from
the title ("Aurat Ka Chakkar Babu Bhaiya - Meme Template" → "Aurat Ka Chakkar Babu Bhaiya"; lists such as "20 Funniest
…" give none). The strip under each format shows them (`GET /api/editor/memes/faces`, read-only; previews through
`GET /api/editor/memes/faces/image`, so the browser only talks to us and the server only fetches pictures the
search found). Picking one and tapping *Add with this picture* saves it to Brand Assets (`POST
/api/editor/memes/faces`, write access) as a `stock` photo with a credit line (format origin and source page;
`saveCreditedImageAsset`) and puts the meme in the video: the format's caption in the bar on top, the famous frame
(often with its own subtitle) below, the business name at the foot. The full picture comes from its site, else the
search engine's copy at 1080 px; at most 8 MB, re-encoded as a JPEG. `EDITOR_MEME_FACES_DISABLED=true` turns the
lookup off (the suggestions then show captions only).

**Rights, read before shipping.** These are stills from films and shows: the producers hold the copyright and the
faces are real actors, several of whom have court orders in India against commercial use of their likeness. A
business ad is commercial use. The panel says so under every strip, nothing is used unless the owner picks it, and
the saved picture keeps its source, but the app does not clear rights. Before turning this on for customers, decide
with legal whether to keep it, limit it to formats whose rights are cleared, or keep it off in production with the
switch. Scraping Bing's results page is also against its terms of use and can break without notice; a licensed source
(or the owner's own picture) is the durable fix.

**Not done.** The Hindi captions and panel text and the 18-format catalogue need a native-speaker pass for fit and
taste; formats are not learned from performance (Lane D's feedback loop could rank them by what the business's
posts earned); a format's sound is not offered (needs licensed clips); the famous-picture save and render were
checked in a browser only with the save answered by the test (the demo is read-only), the real save path by tests; the suggestions panel
was checked in a browser only against the earlier standalone version of the panel, not inside the finished
editor (uploads need a signed-in account), so its tap-to-add is covered by tests of `insertMeme` and the card only.

## Review before shipping (flagged)

- **Tip thresholds** above are proposals, and the wording of the nine tips, in English and Hindi.
- **Starter meme content**: the 12 card labels, hints, fixed phrases ("POV:", "Nobody: / Me:", "Unpopular
  opinion:", "Fun fact:", "X be like:", "This / That / VS", "Expectation / Reality"), the placeholder examples, the
  ready-made starter words (`editor.memes.d.*`, shown on every new meme) and the tag keywords that drive suggestions.
- **Hindi** under `editor.tips.*` and `editor.memes.*` (including the caption and "Put it in my video" strings) is AI-written and needs native review (for example
  "कल्पना कीजिए:" for "POV:", "मेरी अलग राय:", "का हाल:", "बनाम", "उम्मीद / हक़ीक़त", and हुक, क्लोज़िंग कार्ड, मीम).
- **Licence notice** next to Upload: "Only use pictures you own or have the right to use."

## Where things are

- `/editor` (`src/app/(app)/editor/`), listed in the sidebar as **Video Studio** while `videoEditor` is on.
  Without the flag the page is a 404, like the render route.
- `src/components/editor/`: `editor-studio` (the guided flow), `entry-choice`, `media-step`, `context-step`,
  `edit-step` (player, timeline, and the Part, Light, Hook & card and Memes tabs; trimming as its own screen),
  `preview-player`, `use-playback`, `use-overlay-images`, `story-timeline`, `part-panel`, `cutter`, `use-filmstrip`,
  `light-panel`, `cards-panel`, `memes-panel`, `meme-post`, `use-meme-thumbs`, `use-meme-preview`, `tips-strip`, `look-filter`, `join-picker`. Text lives under `editor.*` in `en.ts` and `hi.ts` (Hindi is
  listed for native review).
- The first card, *AI-made trending video*, links to `/generator?contentType=video`, so the existing
  generator is untouched.
- `src/lib/editor/`: `default-plan.ts` (starting plan, reorder, remove, photo time), `cut.ts` (range, split,
  frame steps, filmstrip timing, transitions: `setJoin`, `joinRoom`), `looks.ts` (presets, sliders, preview
  matrix), `client.ts` (posts the plan to `/api/editor/render`). All pure except `client.ts`, and tested.
- Uploads reuse the Brand Assets endpoints, so a video over 60 s is refused until the upload limit is raised (see *One-minute limit* below).
- **Cutter**: pick a video part on the timeline and tap *Trim or split*; a screen with a preview, a frame strip and
  two handles opens. Drag a handle, or focus it and use the arrow keys (0.1 s, Shift 1 s, Alt one frame). Back and
  forward buttons step one frame, Play plays only the kept part, and **Split here** cuts the part into two
  chunks at the playhead (the second follows with a hard cut; every chunk of the same video stays outlined on
  the strip). Pieces shorter than 0.5 s and anything that would pass 60 s are refused.
- The strip's thumbnails are made in the browser (`use-filmstrip.ts`: a hidden video seeks and a canvas
  grabs frames). If the browser cannot read frames (storage without CORS headers) the strip shows a message
  and the handles still work.
- **Transitions**: the "How it starts" chip in the Part tab opens a small picker. A transition can be at most half the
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

## Polish (chunk 6)

- Steps fade and slide in through `MotionConfig reducedMotion="user"`, so a device set to reduce motion gets a
  plain fade (the preview player and timeline are not animated by this).
- The progress list's label is translated (`editor.steps.progress`); no editor text is left hard-coded.
- Empty states say what to do: the file picker explains how to upload, or points at the other tab when the
  files are there; a hint explains why Continue is off until a file is picked.
- The finished screen has **Keep editing** next to **Edit another**, so a wrong detail does not mean starting
  over. The edit plan is kept.
- New Hindi strings are under `editor.*`, so they are covered by the existing native-review flag.
- Not done: the preview is still silent, and no viewer-role or phone-width check while signed in (see *Open work*).

## Open work

- **The preview is silent and approximate in one place.** Like the export it has no sound; transitions move like
  ffmpeg's but are drawn by CSS, so the export is the exact version. The render skips an overlay whose template is unknown or whose required blank is empty and
  reports it in `skippedOverlays`.
- **No facts strip.** The generator adds the doctor and contact strip that regulated businesses must show;
  the editor does not, because the footage is the owner's own. A clinic should add a follow-up card with its
  details until this is decided.
- **Hindi wording** of the templates and the editor's other new text is listed for native review.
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
