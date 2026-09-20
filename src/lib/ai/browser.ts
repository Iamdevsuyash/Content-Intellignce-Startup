"use client";

/**
 * Browser-side helper for calling Sitare AI routes. Reads the provider/model/key the user saved
 * in Settings (localStorage) and forwards them as headers, so keys can be rotated live.
 */
import { AI_HEADERS } from "./headers";

export const AI_SETTINGS_KEY = "sitare.ai.settings";

export interface BrowserAISettings {
  provider: "auto" | "anthropic" | "openai" | "gemini" | "mock";
  model: string;
  apiKey: string;
  baseUrl: string;
}

export const DEFAULT_BROWSER_AI_SETTINGS: BrowserAISettings = { provider: "auto", model: "", apiKey: "", baseUrl: "" };

export function loadAISettings(): BrowserAISettings {
  if (typeof window === "undefined") return DEFAULT_BROWSER_AI_SETTINGS;
  try {
    const raw = window.localStorage.getItem(AI_SETTINGS_KEY);
    return raw ? { ...DEFAULT_BROWSER_AI_SETTINGS, ...(JSON.parse(raw) as Partial<BrowserAISettings>) } : DEFAULT_BROWSER_AI_SETTINGS;
  } catch {
    return DEFAULT_BROWSER_AI_SETTINGS;
  }
}

export function saveAISettings(s: BrowserAISettings) {
  try {
    window.localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function aiHeaders(): Record<string, string> {
  const s = loadAISettings();
  const h: Record<string, string> = {};
  if (s.provider && s.provider !== "auto") h[AI_HEADERS.provider] = s.provider;
  if (s.model) h[AI_HEADERS.model] = s.model;
  if (s.apiKey) h[AI_HEADERS.apiKey] = s.apiKey;
  if (s.baseUrl) h[AI_HEADERS.baseUrl] = s.baseUrl;
  return h;
}

export interface AIMeta {
  provider: string;
  model: string;
  mock: boolean;
  latencyMs: number;
  fallbackReason?: string;
}

export async function callAI<TOut, TIn = unknown>(path: string, body?: TIn): Promise<{ data: TOut; meta: AIMeta }> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", ...aiHeaders() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json()) as { data?: TOut; meta?: AIMeta; error?: string };
  if (!res.ok || !json.data) throw new Error(json.error ?? `Request failed (${res.status})`);
  return { data: json.data, meta: json.meta ?? { provider: "mock", model: "", mock: true, latencyMs: 0 } };
}
