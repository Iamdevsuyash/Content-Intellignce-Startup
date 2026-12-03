# Short video: speed and hosting — status and next steps

Branch: `feature/vercel-ffmpeg` (PR #22, draft). Written 2026-10-21 so the work can be picked up later.
Related: [VIDEO_PIPELINE.md](VIDEO_PIPELINE.md), [../guides/CLOUD_RUN_RENDER.md](../guides/CLOUD_RUN_RENDER.md), [../guides/CONFIGURATION.md](../guides/CONFIGURATION.md).

## Goal

Make the short video reliable at $0 on Vercel Hobby (300 s function limit, small CPU), with free LLM/image
models and deterministic composition, and keep a clean path to paid tiers later (provider config only).

## What we learned

- The ffmpeg render is **not** the bottleneck: a typical 25 s, 1080×1920, 6-scene video renders in ~19 s on one
  core (`zoompan` is ~5 s of that; replacing it was judged not worth it). In the Docker image it took 13.4 s.
- The time goes to the network stages in one long function: ~6 Cloudflare pictures (~35 s each, 4 at a time),
  a vision review per picture with up to 3 redraws, Gemini TTS (rate-limited, waits up to 65 s), LLM calls.
- A whole video cannot be trusted to fit one 300 s request. Fix the architecture, not the tuning.
- Bundling `ffmpeg-static` (80 MB) put a copy in 8 Vercel functions (~640 MB per deployment) and filled the
  free "function storage". Retention for old deployments was shortened by the owner.

## Architecture (target)

1. **Plan:** one fast, template-constrained LLM call → validated spec (not yet done, see Next steps).
2. **Assets in parallel:** narration, pictures, music start together; asset-first; cached by hash.
3. **Compose deterministically:** overlays drawn by our own drawer; `VideoTimeline` → a `VideoRenderer`.
4. **Orchestrate in small steps:** stage-by-stage handoff so no request nears the host limit.
5. **Render off the function:** Cloud Run worker (same ffmpeg renderer), with local fallback.

## Done on the branch

| Item | Where |
|---|---|
| Bundled ffmpeg fallback; CI keeps it out of tests (`FFMPEG_NO_BUNDLED=1`, so CI skips render tests) | `src/lib/video/ffmpeg.ts`, `package.json` |
| Daily limits, voiceover policy, time budget | `src/lib/pipeline/video-limits.ts` |
| Old videos cleaned up (`VIDEO_KEEP_LAST`) | `src/lib/assets/video-retention.ts` |
| Faster pictures (`VIDEO_SCENE_CONCURRENCY`, `VIDEO_IMAGE_ATTEMPTS`) | `src/lib/pipeline/stages/image-generation.ts` |
| Video option offered without running the bundled binary from a page (`ffmpegAvailable`) | `src/lib/video/ffmpeg.ts` |
| Status page: why videos are on/off, speech, limits, worker | `GET /api/video/status` |
| Stage-by-stage handoff (`GENERATION_HANDOFF=1`), poll-driven continuation, state kept on the stage record | `orchestrator.ts`, `GET /api/generations/[id]`, `Repository.claimGenerationHandoff` |
| Narration spoken in parallel with pictures, cached in storage until composition | `stages/voiceover.ts`, `video-composition.ts` |
| Per-run timing log: `[sitare/pipeline] generation … done: script 4.1s, …` | `orchestrator.ts` |
| Cloud Run render worker, remote renderer, local fallback, deploy script and guide | `worker/render/`, `src/lib/video/remote*.ts` |

Tests: `npm run check` passes (1073). With no ffmpeg installed (as on CI) 31 render tests skip and none fail.

## Open items that need the owner (accounts, config)

1. **Deploy the worker:** `worker/render/deploy.sh <gcp-project-id> [region]`, then set `RENDER_WORKER_URL` and
   `RENDER_WORKER_TOKEN` in Vercel (Preview + Production) and redeploy. Confirm `/api/video/status` → `renderer: "remote"`.
2. **Vercel env (Preview + Production):** `GENERATION_HANDOFF=1`, `VIDEO_SCENE_CONCURRENCY=6`, `VIDEO_IMAGE_ATTEMPTS=1`,
   `VIDEO_KEEP_LAST=5`, `VIDEO_DAILY_LIMIT=5`, `VIDEO_VOICEOVER_DAILY_LIMIT=2` (it may still be `0` from the speed test;
   leave `VIDEO_CLIP_PROVIDER` and the music key unset, both cost money).
3. **Voiceover was silent** in the last test: read the video's Quality check (limit used up, Gemini 429, or no TTS key) and
   `/api/video/status` → `speech` / `limits`.
4. **Send one real timing line** (`done: …`) from Vercel Logs after a video, so the next step is chosen from data.

## Next steps (in order)

1. **Remove the 80 MB binary from Vercel** once the worker is confirmed: drop the `outputFileTracingIncludes` entries in
   `next.config.ts` (generations, regenerate, editor render, `/api/video/status`) and stop offering the bundled build on
   Vercel; keep it for local development. Frees ~640 MB per deployment. Do **not** do this before the worker works.
2. **Merge the script and storyboard LLM calls** into one template-constrained call with a tight schema (no repair loop).
   Try a fast free model for it (Groq, Cerebras or Workers AI through the provider-agnostic layer).
3. **Per-picture review:** stop the review-and-redraw loop for videos; keep one review of all frames (already exists) and
   regenerate only a failed scene on request or in the background (scene-level regeneration).
4. **Open-source TTS on the worker** (Kokoro or Piper; both have Hindi) to remove Gemini's ~2 narrated videos a day;
   put it behind the speech abstraction as a second provider.
5. **Progressive draft:** show the storyboard cards with their text and brand within seconds, swap pictures in as they
   arrive, finish with the render.
6. **Caches:** pictures by prompt and brand, per-industry background packs, a per-workspace end card rendered once.
7. **Drive continuation without the open tab** (optional): a self-call or cron/queue (QStash, Inngest) instead of the
   poll, so a closed tab does not pause a video. Needs a way to carry or re-resolve AI overrides (production uses stored workspace keys).
8. **Voice-cache leftovers and scene images:** generation folders still keep scene pictures; add cleanup if Supabase's 1 GB gets tight.
9. **Paid tier switch:** providers by config only (LLM, TTS, image/video models), no architecture change.
10. **Merge to `main`:** mark PR #22 ready only after a real video is timed on the preview and the checklist in the PR
    description is ticked (Vercel run under ~150 s is a go; over ~220 s means rely on the worker).

## Decisions made

- Cloud Run (free tier, billing card needed, $0 under limits) is the worker host; Oracle free VM is the alternative.
- Browser-side rendering (WebCodecs) is only a possible later preview, not the main path (phones, background tabs).
- The frontend never calls AI providers; rendering is infrastructure behind `VideoRenderer`.
- Handoff is opt-in (`GENERATION_HANDOFF=1`), off for Docker/VM installs that have no time limit.

## Known limits

- With handoff, a video only advances while the owner has the generator page open; a job with no poll for 10 minutes is
  reported as stopped.
- CI cannot push workflow-file changes from the current token (no `workflow` scope); to run render tests in CI add an
  `apt-get install -y ffmpeg` step to `.github/workflows/ci.yml` after `gh auth refresh -s workflow`.
- Vercel Hobby is non-commercial under Vercel's terms (accepted for the pilot).
