# Render worker on Cloud Run

Short videos are rendered by ffmpeg. On a serverless host such as Vercel Hobby that has to fit inside a
small, slow function. The render worker moves just that step to a container with a real CPU and no function
time limit; everything else (script, pictures, voice, overlays) stays in the app.

```
Sitare backend ── scene files ──▶ Supabase Storage (signed URLs)
      │                                   ▲
      └── render recipe (JSON) ──▶ Cloud Run worker ── downloads ──┘
                                       │ ffmpeg
      ◀──────────── MP4 ───────────────┘
```

The worker runs the same renderer as a local render (`src/lib/video/ffmpeg.ts`), so a video looks the same
either way. It is optional: without `RENDER_WORKER_URL` the app renders locally as before.

## What it costs

Cloud Run's free tier (about 180,000 vCPU-seconds and 2 million requests a month, per billing account)
covers a few thousand short videos; the service scales to zero. A Google Cloud project needs billing enabled
(a card), but stays at $0 under the free tier. Check Google's current limits before relying on this.

## Deploy

You need a Google Cloud project with billing and the `gcloud` CLI (`gcloud auth login`).

```bash
worker/render/deploy.sh <project-id> [region]      # region defaults to asia-south1 (Mumbai)
```

The script stages a small build context, builds the image in Cloud Build, deploys the service with one
render per instance (`--concurrency 1`), 2 vCPU, 2 GiB and a 300 s request limit, and prints:

```
RENDER_WORKER_URL=https://sitare-render-xxxxx.a.run.app
RENDER_WORKER_TOKEN=...
```

Set `RENDER_WORKER_TOKEN` yourself before running it to choose the secret. The service is open at the
network level; the token is the lock (every request needs `Authorization: Bearer <token>`).

## Configure the app

In Vercel (or `.env`), for every environment that makes videos:

| Variable | Value |
|---|---|
| `RENDER_WORKER_URL` | the service URL, without a trailing slash |
| `RENDER_WORKER_TOKEN` | the same token the worker was deployed with |

Storage must be Supabase (`STORAGE_DRIVER=supabase` or the service-role key set): the worker downloads the
scene files from signed URLs, which local disk cannot give.

With both set, `VIDEO_RENDERER=auto` uses the worker first. `VIDEO_RENDERER=ffmpeg` forces local rendering,
`VIDEO_RENDERER=remote` insists on the worker. If the worker fails (down, busy, a bad file), the render falls
back to local ffmpeg when there is one; `VIDEO_RENDER_FALLBACK=off` makes it fail instead.

Check it: signed in, open `/api/video/status`. `renderer` should read `remote`.

## Operating it

- **Logs:** Cloud Run → the service → Logs. Each render logs `[render-worker] N scenes, downloads … ms, render … ms`.
- **Speed:** raise `--cpu` (up to 4) in `deploy.sh` for faster renders; x264 uses up to 4 threads. `VIDEO_RENDER_PRESET`
  on the service (default `veryfast`; `ultrafast` is about 40 % quicker with larger files) changes speed against file size.
- **Busy:** a second request to a busy instance gets 429 and the app falls back or reports it; Cloud Run starts
  another instance for new requests up to `--max-instances`.
- **Rotating the token:** redeploy with a new `RENDER_WORKER_TOKEN` and update Vercel.
- **Run it locally:** `RENDER_WORKER_TOKEN=x npm run dev:render-worker` needs ffmpeg installed.

## Protocol

`POST /render` with a JSON `RenderRequest` (`src/lib/video/remote-protocol.ts`: the timeline with every file as a
URL, and the time the render may take) answers `200 video/mp4` (headers `x-render-ms`, `x-duration-sec`,
`x-video-width`, `x-video-height`) or a JSON `{ "error": "…" }` with 400 (bad request), 401, 413, 429 (busy), 502
(a file could not be downloaded) or 500. `GET /healthz` answers 200.
