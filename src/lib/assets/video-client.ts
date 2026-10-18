/**
 * Browser side of a video upload: measures the clip with a <video> element (length, size, a poster
 * frame), asks the app where to send it, uploads it straight to storage, and finishes the upload.
 * Videos never pass through the app server (its request limit is a few MB).
 */
import { createClient } from "@/lib/supabase/client";
import type { Asset } from "@/lib/types";
import type { ClientVideoMeta } from "./video-upload";

interface Target {
  target: { kind: "supabase"; bucket: string; path: string; token: string } | { kind: "local"; path: string };
  path: string;
  maxBytes: number;
}

async function api<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!res.ok || json.data === undefined) throw new Error(json.error ?? "Upload failed");
  return json.data;
}

/** What the browser can read from the file; undefined when it cannot decode it (e.g. HEVC in Chrome). */
export function measureVideo(file: File): Promise<ClientVideoMeta | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "metadata";
    video.playsInline = true;
    const done = (meta?: ClientVideoMeta) => {
      URL.revokeObjectURL(url);
      resolve(meta);
    };
    const timer = setTimeout(() => done(), 15_000);
    video.onerror = () => {
      clearTimeout(timer);
      done();
    };
    video.onloadedmetadata = () => {
      const base = { durationSec: video.duration, width: video.videoWidth, height: video.videoHeight };
      if (!(base.durationSec > 0) || !base.width || !base.height) {
        clearTimeout(timer);
        return done();
      }
      video.onseeked = () => {
        clearTimeout(timer);
        try {
          const scale = Math.min(1, 960 / Math.max(base.width, base.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(base.width * scale);
          canvas.height = Math.round(base.height * scale);
          canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
          done({ ...base, posterBase64: canvas.toDataURL("image/jpeg", 0.8).split(",")[1] });
        } catch {
          done(base);
        }
      };
      video.currentTime = Math.min(1, base.durationSec / 2);
    };
    video.src = url;
  });
}

function putWithProgress(url: string, file: File, onProgress?: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error((JSON.parse(xhr.responseText || "{}") as { error?: string }).error ?? "Upload failed")));
    xhr.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    xhr.send(file);
  });
}

export async function uploadVideoClip(file: File, meta: { description: string; tags: string[] }, onProgress?: (fraction: number) => void): Promise<Asset> {
  const [client, target] = await Promise.all([
    measureVideo(file),
    api<Target>("/api/assets/video/target", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ contentType: file.type, bytes: file.size }) }),
  ]);
  if (target.target.kind === "supabase") {
    const { error } = await createClient().storage.from(target.target.bucket).uploadToSignedUrl(target.target.path, target.target.token, file, { contentType: file.type });
    if (error) throw new Error(error.message);
    onProgress?.(1);
  } else {
    await putWithProgress(`/api/assets/video/local?path=${encodeURIComponent(target.path)}`, file, onProgress);
  }
  return api<Asset>("/api/assets/video/complete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path: target.path, contentType: file.type, description: meta.description, tags: meta.tags, client }),
  });
}
