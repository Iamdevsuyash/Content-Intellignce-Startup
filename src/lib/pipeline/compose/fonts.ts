/**
 * Brand font loading for the composer. Satori needs raw TTF/OTF/WOFF bytes (not WOFF2), so we
 * ask the Google Fonts CSS API without a browser user agent, which makes it serve TrueType.
 * Fonts are cached per process. When a font cannot be fetched the composer falls back to the
 * font bundled with `next/og`, so composition never fails on a font.
 */

export interface ComposerFont {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 500 | 600 | 700 | 800;
  style: "normal";
}

const cache = new Map<string, Promise<ComposerFont | null>>();

export function remoteFontsEnabled() {
  return process.env.COMPOSER_REMOTE_FONTS !== "false";
}

async function fetchGoogleFont(family: string, weight: ComposerFont["weight"]): Promise<ComposerFont | null> {
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@${weight}&display=swap`;
  try {
    const css = await fetch(url, { signal: AbortSignal.timeout(8_000) }).then((r) => (r.ok ? r.text() : ""));
    const match = /src:\s*url\(([^)]+)\)\s*format\('(truetype|opentype|woff)'\)/.exec(css);
    if (!match) return null;
    const res = await fetch(match[1], { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    return { name: family, data: await res.arrayBuffer(), weight, style: "normal" };
  } catch {
    return null;
  }
}

function load(family: string, weight: ComposerFont["weight"]) {
  const key = `${family}:${weight}`;
  let p = cache.get(key);
  if (!p) {
    p = fetchGoogleFont(family, weight).then((f) => {
      if (!f) {
        console.warn(`[sitare/compose] font "${family}" ${weight} unavailable, using the default font`);
        cache.delete(key); // retry on the next post
      }
      return f;
    });
    cache.set(key, p);
  }
  return p;
}

/** Heading font at 700/800 and body font at 400/600. Missing fonts are left out. */
export async function loadBrandFonts(headingFont: string, bodyFont: string): Promise<ComposerFont[]> {
  if (!remoteFontsEnabled()) return [];
  const fonts = await Promise.all([load(headingFont, 700), load(headingFont, 800), load(bodyFont, 400), load(bodyFont, 600)]);
  return fonts.filter((f): f is ComposerFont => !!f);
}
