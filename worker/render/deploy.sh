#!/usr/bin/env bash
# Deploys the render worker to Cloud Run from a clean, small build context.
#
#   worker/render/deploy.sh <gcp-project-id> [region]
#
# Needs the gcloud CLI, signed in (`gcloud auth login`) with billing enabled on the project.
# Set RENDER_WORKER_TOKEN first to keep your own secret; otherwise one is generated and printed.
# It prints the two values to put in Vercel: RENDER_WORKER_URL and RENDER_WORKER_TOKEN.
set -euo pipefail

PROJECT="${1:?usage: worker/render/deploy.sh <gcp-project-id> [region]}"
REGION="${2:-asia-south1}"
SERVICE="${SERVICE:-sitare-render}"
TOKEN="${RENDER_WORKER_TOKEN:-$(head -c 32 /dev/urandom | base64 | tr -d '/+=\n' | cut -c1-40)}"

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CTX="$(mktemp -d)"
trap 'rm -rf "$CTX"' EXIT
mkdir -p "$CTX/worker/render" "$CTX/src/lib"
cp "$ROOT/worker/render/"{Dockerfile,package.json,server.ts} "$CTX/worker/render/"
cp -r "$ROOT/src/lib/video" "$CTX/src/lib/video"
cp "$ROOT/worker/render/Dockerfile" "$CTX/Dockerfile"   # `--source` looks for it at the top

gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project "$PROJECT"

# One render per instance (each uses every core), 2 vCPU / 2 GiB, up to the 5 minute request limit we ask of it.
# Unauthenticated at the network level: the bearer token is the lock.
gcloud run deploy "$SERVICE" \
  --project "$PROJECT" --region "$REGION" \
  --source "$CTX" \
  --concurrency 1 --cpu 2 --memory 2Gi --timeout 300 \
  --min-instances 0 --max-instances 2 \
  --allow-unauthenticated \
  --set-env-vars "RENDER_WORKER_TOKEN=$TOKEN"

URL="$(gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format 'value(status.url)')"
echo
echo "Done. Put these in Vercel (Settings > Environment Variables, Preview and Production), then redeploy:"
echo "  RENDER_WORKER_URL=$URL"
echo "  RENDER_WORKER_TOKEN=$TOKEN"
