# Manual video editor — plan and status

Goal: a user who has never edited video can cut their own videos and photos into short chunks, fix the
lighting, add a hook, transitions, a meme and a follow-up card, and export an MP4. **No AI reads the
video and no outside API key is needed.** The only "context" is what the user types at upload; meme and
tip suggestions are plain keyword matching on it.

Behind the `videoEditor` flag in `src/lib/features.ts` (off). Related: [VIDEO_PIPELINE_PLAN.md](VIDEO_PIPELINE_PLAN.md).

## User flow

1. **Entry question** when the user starts a video: *AI-generated trending video* (the existing
   generator), *my own video*, or *my own photos*.
2. Own video or photos: pick files (videos up to 78 s each) and answer a short **context** box: what it
   is about, plus tags.
3. They land on the **editing page**, which is the product. Minimal, one screen:
   - **Preview** on top, **filmstrip timeline** below it. Drag two handles to pick a part; the chosen
     part is highlighted in a bar above the strip. **Split** cuts the video into small chunks; each chunk
     can be dropped, reordered or given a transition.
   - **Light** panel: brightness, contrast, colour and warmth sliders, plus one-tap presets (Brighter,
     Warm, Punchy). Manual: nothing measures the footage.
   - **Shelf:** hook templates (first 2–4 s), transitions, memes suggested from the context, and a
     follow-up card (business name and Instagram handle from the Business Profile).
   - **Tips strip** at the bottom: short, saved advice that follows what the user is doing (for example
     "Open with your hook in the first 2 seconds", "No cut for 8 s here: add a zoom or a meme").
     Tips come from saved text and the user's own cut points, not from analysing the picture.
4. Export an MP4.

## Architecture

```
browser editor ──► EditPlan (JSON, Zod)  ──► planToTimeline ──► VideoTimeline ──► ffmpeg renderer ──► MP4
 preview only       src/lib/editor/types.ts    src/lib/editor/plan.ts   src/lib/video (Lane C)
```

- `EditPlan` (`src/lib/editor/types.ts`):
  - `sources`: uploaded videos (with length) and photos.
  - `segments`: kept pieces, each from one source, with an optional `transitionIn` per join. A photo
    piece starts at 0 and stays on screen 0.5–8 s.
  - `look`: lighting sliders, -1..1, applied to the whole video.
  - `overlays`: `hook` | `meme` | `followup`, placed on the output timeline.
  - `context`: what the user typed at upload.
  - Checks: videos ≤ 78 s, parts ≥ 0.5 s and inside their source, no transition on the first part, a
    transition shorter than the parts it joins, unique ids, overlays inside the finished video, finished
    video ≤ 78 s.
- `planToTimeline` (`src/lib/editor/plan.ts`) converts a plan to the renderer-neutral `VideoTimeline`. The
  caller supplies each source's storage key and still and a function that draws each overlay, so the
  seam needs no files. Photos become still scenes with a slow zoom; videos become trimmed clip scenes.
- The browser only previews (a `<video>` element and canvas thumbnails; lighting shown with CSS filters).
  The server renders.

## Rendering

`VideoTimeline` (`src/lib/video/types.ts`, Lane C) gained two optional, additive fields that old timelines
never set: `TimelineScene.transitionIn` (a join kind and length per scene; no value means a cut) and
`VideoTimeline.look` (brightness, contrast, saturation, warmth). When any scene sets `transitionIn` the
timeline is in per-join mode: ffmpeg uses `xfade` for fades (`fade`, `slide`, `wipe`, `zoom`, `whip`) and
`concat` for cuts, and the length equals `planDuration`. The look is applied to the footage only, before the
layers, so overlays keep their colours. Timelines without `transitionIn` render exactly as before.

`renderEditPlan` (`src/lib/editor/render.ts`) checks every file belongs to the workspace, is the right kind
and is long enough, prepares stills (photos at 1.5× the frame so the slow zoom stays sharp), renders and
saves a `generated` MP4 asset. Tests: `tests/editor-render.test.ts` (graph maths, plus real renders that read
pixels) and `tests/editor-service.test.ts`.

## Where things are (chunk 3a)

- `/editor` (`src/app/(app)/editor/`), listed in the sidebar as **Video Studio** while `videoEditor` is on.
  Without the flag the page is a 404, like the render route.
- `src/components/editor/`: `editor-studio` (the guided flow), `entry-choice`, `media-step`, `context-step`,
  `edit-step`. Text lives under `editor.*` in `en.ts` and `hi.ts` (Hindi is listed for native review).
- The first card, *AI-made trending video*, links to `/generator?contentType=video`, so the existing
  generator is untouched. Agree with Lane C before moving that question into the generator itself.
- `src/lib/editor/default-plan.ts` builds the starting plan and does the list edits (pure, tested);
  `src/lib/editor/client.ts` posts the plan to `/api/editor/render`.
- Uploads reuse the Brand Assets endpoints, so a video over 60 s is refused until Lane A's change below lands.
- **Cutter** (`cutter.tsx`, logic in `src/lib/editor/cut.ts`): select a video part with the scissors button and a
  preview, a frame strip and two handles appear. Drag a handle, or focus it and use the arrow keys (0.1 s,
  Shift 1 s, Alt one frame). The bar above the strip states the kept range. Back and forward buttons step one
  frame, Play plays only the kept part, and **Split here** cuts the part into two chunks at the playhead
  (the second follows with a hard cut; every chunk of the same video stays outlined on the strip). Pieces
  shorter than 0.5 s and anything that would pass 78 s are refused.
- The strip's thumbnails are made in the browser (`use-filmstrip.ts`: a hidden video seeks and a canvas
  grabs frames). If the browser cannot read frames (storage without CORS headers) the strip shows a
  message and the handles still work.
- Verified: the cutter was driven in headless Edge against a generated 10 s video (14 checks: thumbnails,
  dragging both handles, keyboard, handles cannot cross, frame steps, playing the selection and stopping at
  its end, click to seek, split, refused sliver, no console errors). That harness was temporary and is not in
  the repo. Still to click through by hand: uploading files and the export step on a signed-in workspace.

## Chunks

| # | Chunk | Status |
|---|---|---|
| 1 | Seam: `EditPlan` schema (videos, photos, look), plan → timeline, `videoEditor` flag | done (this PR) |
| 2 | Render: per-join transitions and lighting in the ffmpeg renderer, `renderEditPlan`, `POST /api/editor/render` | done (this PR) |
| 3a | `/editor` page: entry question, pick or upload videos and photos, context, a plain parts list (reorder, remove, photo time on screen) and Make my video | done (this PR) |
| 3b | Cutting tools: preview, filmstrip, two handles, frame steps, split into chunks | done (this PR) |
| 4 | Light panel, hook and follow-up templates, transition presets, tips strip | |
| 5 | Memes: library with licence field, keyword matching, placement | |
| 6 | Polish: motion and empty states, i18n (`en.ts` and `hi.ts`), docs | |

## Known gaps

- **Overlays are not drawn yet.** The render service skips hook, meme and follow-up overlays (the response
  reports `skippedOverlays`) until the template libraries of chunks 4 and 5 exist.
- **Renders run inside the request.** `POST /api/editor/render` is synchronous (`maxDuration` 300, about a
  minute for a minute of footage on one core). Move it to a job like generations if renders get longer or
  the host's request limit is lower.
- **ffmpeg only.** Shotstack ignores per-join kinds and the look, so the editor refuses to render without
  ffmpeg (503).
- **Source audio** is not used, as with clip scenes today.
- **Upload limit.** The asset upload path caps clips at 60 s (`MAX_CLIP_SEC`, Lane A). The editor's limit
  is 78 s (`EDITOR_MAX_SEC`). See the request below.
- **Entry question lives in the generator** (`app/(app)/generator`, Lane C): chunk 3 touches that page
  minimally; agree it with Lane C first.
- **Meme licensing.** Ship only memes we may use: our own text and sticker cards, or CC0 clips. Each meme
  stores its licence.
- **Hosting.** The ffmpeg renderer needs an ffmpeg binary on the server (see VIDEO_PIPELINE_PLAN.md).

## Request to Lane A (`@chiranjeetbiswas`): editor uploads up to 78 s

`validateVideoMeta` in `src/lib/assets/video-upload.ts` rejects clips over `MAX_CLIP_SEC` (60 s), and that
constant also bounds the generator's clip scenes. The editor needs 78 s. Smallest change that leaves
generator behaviour as it is: add an optional second argument,
`validateVideoMeta(meta, { maxDurationSec = MAX_CLIP_SEC } = {})`, and let the editor's upload route pass
`EDITOR_MAX_SEC`. No change to existing callers. Needed before chunk 3.
