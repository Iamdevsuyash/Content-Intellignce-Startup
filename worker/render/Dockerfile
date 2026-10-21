# Sitare render worker. The build context is laid out like the repository (worker/render and src/lib/video),
# which `deploy.sh` stages; building from the repository root with `-f worker/render/Dockerfile` works too.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY worker/render/package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund

COPY worker/render/server.ts ./worker/render/server.ts
COPY src/lib/video ./src/lib/video

ENV NODE_ENV=production \
    PORT=8080 \
    VIDEO_RENDER_PRESET=veryfast
EXPOSE 8080

# `--conditions=react-server` lets the shared `server-only` import load outside Next.js.
CMD ["node", "--conditions=react-server", "--import", "tsx", "worker/render/server.ts"]
