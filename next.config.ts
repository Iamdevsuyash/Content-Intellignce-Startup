import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Serverless hosts (Vercel) have no ffmpeg: ship the static build from `ffmpeg-static` with the video routes.
  serverExternalPackages: ["ffmpeg-static"],
  outputFileTracingIncludes: {
    "/api/generations": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/generations/[id]/regenerate": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/editor/render": ["./node_modules/ffmpeg-static/ffmpeg"],
    // So its report of whether the bundled binary is there matches the render routes.
    "/api/video/status": ["./node_modules/ffmpeg-static/ffmpeg"],
  },
};

export default nextConfig;
