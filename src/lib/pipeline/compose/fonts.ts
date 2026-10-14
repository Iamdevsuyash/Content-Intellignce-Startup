/**
 * Brand fonts for the composer. Satori needs TTF/OTF/WOFF bytes, so fonts are fetched from the
 * Google Fonts CSS API (which serves TTF to non-browser clients), cached in memory and on disk
 * (`FONT_CACHE_DIR`, default `.data/fonts`). Text in non-Latin scripts also loads the matching
 * Noto Sans family, because brand fonts usually lack those glyphs.
 *
 * Offline or on failure the font is reported as missing and the composer falls back to the
 * font bundled with `next/og`; quality check surfaces that as a warning.
 */
import "server-only";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { BrandFont } from "@/lib/types";

export type FontWeight = 400 | 700;

export interface LoadedFont {
  name: string;
  data: ArrayBuffer;
  weight: FontWeight;
  style: "normal";
}

export interface FontSet {
  fonts: LoadedFont[];
  /** Families that could not be loaded (rendered with the fallback font instead). */
  missing: string[];
}

const FETCH_TIMEOUT_MS = 8_000;

/** Unicode scripts the brand fonts rarely cover, with the Noto family that does. */
const SCRIPT_FONTS: { test: RegExp; family: string }[] = [
  { test: /[ऀ-ॿ]/, family: "Noto Sans Devanagari" },
  { test: /[ঀ-৿]/, family: "Noto Sans Bengali" },
  { test: /[਀-੿]/, family: "Noto Sans Gurmukhi" },
  { test: /[઀-૿]/, family: "Noto Sans Gujarati" },
  { test: /[஀-௿]/, family: "Noto Sans Tamil" },
  { test: /[ఀ-౿]/, family: "Noto Sans Telugu" },
  { test: /[ಀ-೿]/, family: "Noto Sans Kannada" },
  { test: /[ഀ-ൿ]/, family: "Noto Sans Malayalam" },
  { test: /[؀-ۿ]/, family: "Noto Sans Arabic" },
];

const memory = new Map<string, Promise<ArrayBuffer | null>>();

function cacheDir() {
  return path.resolve(/*turbopackIgnore: true*/ process.env.FONT_CACHE_DIR || ".data/fonts");
}

function cacheFile(dir: string, family: string, weight: FontWeight) {
  return path.join(dir, `${family.replace(/[^A-Za-z0-9]+/g, "-")}-${weight}.ttf`);
}

/**
 * The Noto family to typeset `text` with when it contains a script Satori cannot shape
 * (Devanagari conjuncts and vowel signs, Bengali, Tamil, Arabic … need a shaping engine), or null
 * for text Satori handles. Only the first script found counts: a zone mixes one script with Latin.
 */
export function complexScriptFamily(text: string): string | null {
  return SCRIPT_FONTS.find((s) => s.test.test(text))?.family ?? null;
}

/**
 * A font as a file on disk, for engines that load fonts by path (sharp/Pango). Fetches and caches
 * it like `loadFont`; when the cache directory is read-only the bytes go to the OS temp dir.
 * Null when the font cannot be fetched. Never throws.
 */
export async function loadFontFile(family: string, weight: FontWeight): Promise<string | null> {
  const data = await loadFont(family, weight);
  if (!data) return null;
  const cached = cacheFile(cacheDir(), family, weight);
  if (await stat(cached).then((s) => s.size > 0, () => false)) return cached;
  const fallback = cacheFile(path.join(tmpdir(), "sitare-fonts"), family, weight);
  try {
    // Written once: later calls (and concurrent posts) find the finished file instead of rewriting it.
    if (await stat(fallback).then((s) => s.size === data.byteLength, () => false)) return fallback;
    await mkdir(path.dirname(fallback), { recursive: true });
    // Written under a unique name and renamed, so a reader never sees a half-written font.
    const partial = `${fallback}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(partial, new Uint8Array(data));
    await rename(partial, fallback);
    return fallback;
  } catch {
    return null;
  }
}

/** Fonts for a post: heading family at 700, body family at 400 and 700, plus script fallbacks for `text`. */
export async function loadPostFonts(heading: BrandFont, body: BrandFont, text: string): Promise<FontSet> {
  const wanted: { family: string; weight: FontWeight }[] = [
    { family: heading, weight: 700 },
    { family: body, weight: 400 },
    { family: body, weight: 700 },
  ];
  for (const s of SCRIPT_FONTS) {
    if (s.test.test(text)) wanted.push({ family: s.family, weight: 400 }, { family: s.family, weight: 700 });
  }

  const unique = wanted.filter((w, i) => wanted.findIndex((x) => x.family === w.family && x.weight === w.weight) === i);
  const loaded = await Promise.all(unique.map(async (w) => ({ ...w, data: await loadFont(w.family, w.weight) })));

  const fonts = loaded.filter((f) => f.data).map((f) => ({ name: f.family, data: f.data!, weight: f.weight, style: "normal" as const }));
  const missing = [...new Set(loaded.filter((f) => !f.data).map((f) => f.family))];
  return { fonts, missing };
}

/** One family/weight as TTF bytes, or null when it cannot be fetched. Never throws. */
export function loadFont(family: string, weight: FontWeight): Promise<ArrayBuffer | null> {
  const key = `${family}:${weight}`;
  let pending = memory.get(key);
  if (!pending) {
    pending = fetchCached(family, weight).catch((err) => {
      console.warn(`[sitare/fonts] ${family} ${weight} unavailable: ${err instanceof Error ? err.message : err}`);
      memory.delete(key); // retry on the next post
      return null;
    });
    memory.set(key, pending);
  }
  return pending;
}

async function fetchCached(family: string, weight: FontWeight): Promise<ArrayBuffer> {
  const file = cacheFile(cacheDir(), family, weight);
  try {
    const bytes = await readFile(file);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  } catch {
    /* not cached yet */
  }

  const css = await fetchText(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}&display=swap`);
  // Without a browser user agent the API answers with one unsplit TTF per family and weight.
  const url = /url\((https:[^)]+)\)\s*format\('(?:truetype|opentype|woff)'\)/.exec(css)?.[1];
  if (!url) throw new Error("no TTF/OTF/WOFF source in the font CSS");
  const data = await fetchBytes(url);

  await mkdir(path.dirname(file), { recursive: true })
    .then(() => writeFile(file, new Uint8Array(data)))
    .catch(() => undefined); // read-only filesystems just skip the disk cache
  return data;
}

async function fetchText(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.text();
}

async function fetchBytes(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.arrayBuffer();
}
