/**
 * The famous pictures behind the meme formats: the face and the dialogue people know a format by ("Aurat ka chakkar,
 * Babu Bhaiya"), so a suggestion is seen, not just read. Looked up live, per format, from a public image search (Bing
 * Images; no key, no API), only when the owner opens the suggestions, and cached for a day.
 *
 * What is kept is a pointer: the picture's title, its address, the search engine's copy (for the preview) and the page
 * it is on, for the credit line. Nothing is stored until the owner picks a picture for their video; then
 * `downloadMemeFace` fetches it and the caller saves it to their Brand Assets with that credit. These are film and TV
 * stills: their makers hold the rights and the faces are real people, which the editor tells the owner.
 *
 * Results are filtered hard: the title must name the format (its keywords), pass the brand-safety and meme filters,
 * and come from a page that is not a shop (posters, stickers, mugs) or a video thumbnail; meme-template sites rank
 * first. The search page is undocumented, so parsing is tolerant: a changed page yields no faces, never an error.
 */
import { createHash } from "node:crypto";
import sharp from "sharp";
import { fetchOrThrow } from "@/lib/trends/sources/types";
import { MEME_FORMATS, type MemeFormat } from "./catalogue";
import { hasPhrase } from "./recommend";
import { memeTitleSafe } from "./trending";

export interface MemeFace {
  /** Stable id: a short hash of the picture's address. */
  id: string;
  /** The picture's title where it was found, usually its dialogue ("Aurat Ka Chakkar Babu Bhaiya - Meme Template"). */
  title: string;
  /** The dialogue from the title ("Aurat Ka Chakkar Babu Bhaiya"); empty when the title is not one (a "Top 20 …" list). */
  dialogue: string;
  /** The full picture on its own site. */
  imageUrl: string;
  /** The search engine's copy of it: always reachable and resizable; the preview, and the fallback for the picture. */
  thumbUrl: string;
  /** The page it is on, for the credit and a link. */
  pageUrl: string;
  /** Where it comes from ("humornama.com"). */
  host: string;
}

export interface MemeFaces {
  formatId: string;
  faces: MemeFace[];
  /** False when the search could not be read (offline, switched off, a format with no famous picture). */
  live: boolean;
}

/** Pictures kept per format. */
export const FACES_PER_FORMAT = 4;
export const FACES_CACHE_TTL_MS = 24 * 3_600_000;
/** After a failed search, the format is not asked for again for this long. */
export const FACES_BACKOFF_MS = 10 * 60_000;
/** Searches run one at a time, this far apart, so opening the suggestions never bursts. */
const SPACING_MS = 500;
/** The largest picture fetched for a video; anything bigger is refused, not read. */
export const MAX_FACE_BYTES = 8 * 1024 * 1024;
const USER_AGENT = "Mozilla/5.0 (compatible; SitareMemeFaces/1.0)";

/** Sites made for meme templates: their pictures are the famous frames, often with the dialogue on them. */
const TEMPLATE_HOSTS = ["humornama.com", "indianmemetemplates.com", "imgflip.com", "getmemetemplates.com", "scrolldroll.com", "memetemplates.in"];
/** Shops, stock libraries, video thumbnails and re-hosts: posters, stickers and mugs, not the meme. */
const SKIP_HOSTS = ["etsystatic.com", "etsy.com", "redbubble.net", "redbubble.com", "media-amazon.com", "amazon.", "flipkart", "pinimg.com", "scdn.co", "igp.com", "ytimg.com", "lookaside.instagram.com", "fbsbx.com", "shutterstock", "alamy", "dreamstime", "istockphoto", "gettyimages", "123rf", "depositphotos", "freepik", "vecteezy", "adobe.com"];
/** Words a template's title carries. */
const TEMPLATE_WORDS = /\b(meme )?templates?\b|\bblank\b/i;

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};
/** On a list when the host is a listed domain or under one; a bare word ("shutterstock") or a prefix ("amazon.") matches anywhere in it. */
const isHost = (host: string, list: string[]) => list.some((h) => (h.includes(".") && !h.endsWith(".") ? host === h || host.endsWith(`.${h}`) : host.includes(h)));
/** The search engine's copies live on its thumbnail hosts; a result pointing anywhere else for one is dropped. */
const ENGINE_COPY = /^https:\/\/[a-z0-9-]+\.mm\.bing\.net\//i;
/** Only public https addresses are ever fetched (never a bare IP or a local name). */
const fetchable = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.includes(".") && !/^[\d.]+$|^\[|localhost$|\.local$|\.internal$/i.test(u.hostname);
  } catch {
    return false;
  }
};

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");
}

/** One image result as the search page lists it. */
export interface ImageResult {
  imageUrl: string;
  thumbUrl: string;
  pageUrl: string;
  title: string;
}

/** The image results on a Bing Images page, in its order. Each result carries its data as JSON in an `m` attribute. */
export function parseImageResults(html: string): ImageResult[] {
  const out: ImageResult[] = [];
  for (const [, raw] of html.matchAll(/class="iusc"[^>]*?\sm="([^"]+)"/g)) {
    try {
      const m = JSON.parse(decodeEntities(raw)) as { murl?: unknown; turl?: unknown; purl?: unknown; t?: unknown };
      if (typeof m.murl !== "string" || typeof m.turl !== "string") continue;
      out.push({ imageUrl: m.murl, thumbUrl: m.turl, pageUrl: typeof m.purl === "string" ? m.purl : "", title: typeof m.t === "string" ? m.t.replace(/[\u{E000}-\u{F8FF}]/gu, "").replace(/\s+/g, " ").trim() : "" });
    } catch {
      /* one broken result is skipped */
    }
  }
  return out;
}

/** A list of memes rather than one ("20 Funniest …", "Top 35 …", "30 Mirzapur Memes That …"): it carries no dialogue. "3 Idiots" is a name. */
const LISTICLE = /^top\s+\d+\b|^\d+\s+(funniest|best|most|hilarious|famous|iconic|viral)\b|^\d+\s.*\b(memes|dialogues|jokes|moments|scenes|templates)\s+(that|which|you|we|to|from|of|on|in|for|ever)\b/i;

/**
 * The dialogue a template's title carries: "Aurat Ka Chakkar Babu Bhaiya - Meme Template" → "Aurat Ka Chakkar Babu
 * Bhaiya". Empty for a list ("20 Funniest …") or a title with nothing left once the site's words are gone.
 */
export function dialogueOf(title: string): string {
  let first = (title.split(/\s[-|–—]\s|\s?\|\s?/)[0] ?? "").trim();
  if (LISTICLE.test(first)) return "";
  // A file name ("Jethalal-meme-templates-07") reads as words, without its running number.
  const fileName = !/\s/.test(first) && /[-_]/.test(first);
  if (fileName) first = first.replace(/[-_]+/g, " ");
  let clean = first
    .replace(/\b(hd|4k|no copyright|meme templates?|blank templates?|templates?|memes?|gifs?|video download|with subtitles|download|imgflip)\b/gi, " ")
    .replace(/["“”‘’]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (fileName) clean = clean.replace(/\s+\d+$/, "");
  // A joining word left hanging once "Memes" is gone ("Sholay Best Dialogues And").
  clean = clean.replace(/(\s+(and|with|for|of|from|the|&))+$/i, "").replace(/[\s,.&(:-]+$/g, "");
  if (clean.length < 4) return "";
  return clean.length > 60 ? `${clean.slice(0, 59).trimEnd()}…` : clean;
}

/** How likely a result is the famous frame: from a template site, titled as a template, with a dialogue in its title. */
function score(r: ImageResult): number {
  return (isHost(hostOf(r.imageUrl), TEMPLATE_HOSTS) || isHost(hostOf(r.pageUrl), TEMPLATE_HOSTS) ? 3 : 0) + (TEMPLATE_WORDS.test(r.title) ? 2 : 0) + (dialogueOf(r.title) ? 1 : 0);
}

/** The best pictures of a format among the results: on topic, safe, not a shop or a thumbnail, one per picture. */
export function facesFor(format: MemeFormat, results: ImageResult[]): MemeFace[] {
  const seen = new Set<string>();
  return results
    .map((r, rank) => ({ r, rank }))
    .filter(({ r }) => {
      const host = hostOf(r.imageUrl);
      if (!host || !fetchable(r.imageUrl) || !ENGINE_COPY.test(r.thumbUrl) || isHost(host, SKIP_HOSTS) || isHost(hostOf(r.pageUrl), SKIP_HOSTS)) return false;
      if (!r.title || !memeTitleSafe(r.title) || !format.keywords.some((k) => hasPhrase(r.title.toLowerCase(), k))) return false;
      if (seen.has(r.imageUrl) || seen.has(r.thumbUrl)) return false;
      seen.add(r.imageUrl).add(r.thumbUrl);
      return true;
    })
    .sort((a, b) => score(b.r) - score(a.r) || a.rank - b.rank)
    .slice(0, FACES_PER_FORMAT)
    .map(({ r }) => ({ id: createHash("sha1").update(r.imageUrl).digest("hex").slice(0, 12), title: r.title.slice(0, 200), dialogue: dialogueOf(r.title), imageUrl: r.imageUrl, thumbUrl: r.thumbUrl, pageUrl: r.pageUrl, host: hostOf(r.pageUrl) || hostOf(r.imageUrl) }));
}

export function memeFacesEnabled(): boolean {
  return process.env.EDITOR_MEME_FACES_DISABLED !== "true";
}

export interface FaceFetchOptions {
  fetchImpl?: typeof fetch;
  nowMs?: number;
  spacingMs?: number;
}

/** One uncached search for a format's pictures. Throws when the page cannot be read. */
export async function fetchMemeFaces(format: MemeFormat, { fetchImpl = fetch }: FaceFetchOptions = {}): Promise<MemeFace[]> {
  if (!format.faceQuery) return [];
  const url = `https://www.bing.com/images/search?q=${encodeURIComponent(format.faceQuery)}&form=HDRSC2&adlt=strict`;
  const res = await fetchOrThrow(fetchImpl, "meme-faces", url, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "en-IN,en;q=0.9" } });
  return facesFor(format, parseImageResults(await res.text()));
}

interface FacesState {
  faces: MemeFace[];
  at: number;
  failedAt: number;
}
const cache = new Map<string, FacesState>();
const inflight = new Map<string, Promise<void>>();
/** Searches wait their turn here, so several formats opening at once make one request at a time. */
let queue: Promise<unknown> = Promise.resolve();
let lastSearchAt = 0;

/** Forget everything cached (tests). */
export function resetMemeFacesCache(): void {
  cache.clear();
  inflight.clear();
  queue = Promise.resolve();
  lastSearchAt = 0;
}

/**
 * A format's famous pictures, from the cache when it is fresh. Concurrent callers share one search; searches for
 * different formats run one at a time; a failure keeps the last good pictures and is not retried for a while. Never
 * throws: an unknown format, a format with no famous picture, the switch being off or an outage give no faces.
 */
export async function getMemeFaces(formatId: string, options: FaceFetchOptions = {}): Promise<MemeFaces> {
  const format = MEME_FORMATS.find((f) => f.id === formatId);
  if (!format?.faceQuery || !memeFacesEnabled()) return { formatId, faces: [], live: false };
  const nowMs = options.nowMs ?? Date.now();
  const known = cache.get(formatId);
  const fresh = known && known.at > 0 && nowMs - known.at < FACES_CACHE_TTL_MS;
  const backingOff = known && known.failedAt > 0 && nowMs - known.failedAt < FACES_BACKOFF_MS;
  if (!fresh && !backingOff && !inflight.has(formatId)) {
    const spacingMs = options.spacingMs ?? SPACING_MS;
    const run = queue.then(async () => {
      const wait = lastSearchAt + spacingMs - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastSearchAt = Date.now();
      try {
        cache.set(formatId, { faces: await fetchMemeFaces(format, options), at: nowMs, failedAt: 0 });
      } catch {
        cache.set(formatId, { faces: known?.faces ?? [], at: known?.at ?? 0, failedAt: nowMs });
      }
    });
    queue = run;
    inflight.set(formatId, run.finally(() => inflight.delete(formatId)));
  }
  await inflight.get(formatId);
  const state = cache.get(formatId);
  return { formatId, faces: state?.faces ?? [], live: Boolean(state && state.at > 0) };
}

/** A picture the search found for this format (from the cache): the only pictures the server ever fetches. */
export function findMemeFace(formatId: string, faceId: string): MemeFace | null {
  return cache.get(formatId)?.faces.find((f) => f.id === faceId) ?? null;
}

/** The search engine's copy at a width (its thumbnail service resizes on request). */
export const thumbAt = (face: Pick<MemeFace, "thumbUrl">, width: number) => `${face.thumbUrl}${face.thumbUrl.includes("?") ? "&" : "?"}w=${width}&rs=1`;

async function readImage(fetchImpl: typeof fetch, url: string): Promise<Uint8Array> {
  if (!fetchable(url)) throw new Error("Not a public picture address.");
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000), headers: { "User-Agent": USER_AGENT, Accept: "image/*" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const size = Number(res.headers.get("content-length") ?? 0);
  if (size > MAX_FACE_BYTES) throw new Error("Too big.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_FACE_BYTES) throw new Error("Too big.");
  return bytes;
}

/**
 * The picture for a video, as a JPEG at most 1080 px wide: the full one from its site, or the search engine's copy
 * when the site does not answer. Throws when neither is a picture.
 */
export async function downloadMemeFace(face: MemeFace, { fetchImpl = fetch }: Pick<FaceFetchOptions, "fetchImpl"> = {}): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  for (const url of [face.imageUrl, thumbAt(face, 1080)]) {
    try {
      const raw = await readImage(fetchImpl, url);
      const meta = await sharp(raw).metadata();
      if (!meta.width || !meta.height || meta.width < 200 || meta.height < 150) continue;
      const { data, info } = await sharp(raw, { animated: false }).rotate().resize({ width: 1080, height: 1350, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true });
      return { bytes: new Uint8Array(data), width: info.width, height: info.height };
    } catch {
      /* try the next copy */
    }
  }
  throw new Error("The picture could not be downloaded.");
}
