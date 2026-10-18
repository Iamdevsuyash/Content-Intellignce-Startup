"use client";

/** Browser calls to the generation job API. AI settings from Settings travel as headers. */
import { aiHeaders } from "@/lib/ai/browser";
import type { ContentGeneration, ContentLanguage, GenerationFormat, GenerationStage, Platform, Tone } from "@/lib/types";
import type { VideoScript } from "@/lib/pipeline/schemas";

export interface CreatePostBody {
  format?: GenerationFormat;
  topic: string;
  platform: Platform;
  tone?: Tone;
  notes?: string;
  language?: ContentLanguage;
  assetIds?: string[];
  /** The Content Ideas trend the post was started from. */
  trendId?: string;
}

export interface RegenerateBody {
  fromStage: GenerationStage;
  feedback?: string;
  differentPhoto?: boolean;
  edits?: Partial<Pick<VideoScript, "headline" | "supportingLine" | "cta" | "caption" | "hashtags" | "beats">>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...aiHeaders(), ...init?.headers }, cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!res.ok || json.data === undefined) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

export const createPost = (body: CreatePostBody) => request<ContentGeneration>("/api/generations", { method: "POST", body: JSON.stringify(body) });
export const getGeneration = (id: string) => request<ContentGeneration>(`/api/generations/${id}`);
export const regeneratePost = (id: string, body: RegenerateBody) =>
  request<ContentGeneration>(`/api/generations/${id}/regenerate`, { method: "POST", body: JSON.stringify(body) });

export const isActive = (g: Pick<ContentGeneration, "status">) => g.status === "queued" || g.status === "running";
