/** YouTube mostPopular source: parsing a sample response and request handling (no network). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { parseYoutubeMostPopular, youtubeSource } from "../src/lib/trends/sources/youtube";
import { SourceRateLimitedError } from "../src/lib/trends/sources/types";

// The fixture is an illustrative sample written by hand from the documented videos.list response
// shape (no API key was available to fetch a real one), not a captured response.
const fixture = readFileSync(path.join(import.meta.dirname, "fixtures", "youtube-most-popular.json"), "utf8");

const KEY = "AIzaSy-test-key-do-not-leak";
const saved = { key: process.env.YOUTUBE_API_KEY, off: process.env.TRENDS_YOUTUBE_DISABLED };
afterEach(() => {
  for (const [name, value] of [["YOUTUBE_API_KEY", saved.key], ["TRENDS_YOUTUBE_DISABLED", saved.off]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

const ctx = (fetchImpl: typeof fetch, region = "IN") => ({ region, topics: [], now: new Date(), fetch: fetchImpl, deadline: Date.now() + 60_000 });

describe("YouTube mostPopular", () => {
  it("turns videos into topic signals", () => {
    const signals = parseYoutubeMostPopular(fixture, "IN");
    assert.equal(signals.length, 3, "a video without a title is skipped");
    const [first, hindi, hidden] = signals;
    assert.equal(first.source, "youtube");
    assert.equal(first.kind, "topic");
    assert.equal(first.region, "IN");
    assert.equal(first.title, "India vs West Indies | Match Highlights");
    assert.equal(first.key, "highlights india indies match west");
    assert.equal(first.traffic, 2450113);
    assert.equal(first.language, "en", "region suffix dropped from the audio language");
    assert.deepEqual(first.newsItems, [{ title: first.title, url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", source: "Sports Channel India" }]);
    assert.equal(first.imageUrl, "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg");
    assert.equal(hindi.language, "hi");
    assert.equal(hindi.imageUrl, "https://i.ytimg.com/vi/abc123XYZ_-/hqdefault.jpg", "falls back to the high thumbnail");
    assert.equal(hidden.traffic, 0, "missing view count");
    assert.equal(hidden.language, "en");
    assert.equal(hidden.imageUrl, null);
  });

  it("tolerates junk", () => {
    assert.deepEqual(parseYoutubeMostPopular("<html>not json</html>", "IN"), []);
    assert.deepEqual(parseYoutubeMostPopular("{}", "IN"), []);
    assert.deepEqual(parseYoutubeMostPopular('{"items":"nope"}', "IN"), []);
    assert.deepEqual(parseYoutubeMostPopular('{"items":[null,{},{"snippet":{}}]}', "IN"), []);
  });

  it("is enabled only with an API key, and can be switched off", () => {
    delete process.env.YOUTUBE_API_KEY;
    delete process.env.TRENDS_YOUTUBE_DISABLED;
    assert.equal(youtubeSource.enabled(), false);
    process.env.YOUTUBE_API_KEY = KEY;
    assert.equal(youtubeSource.enabled(), true);
    process.env.TRENDS_YOUTUBE_DISABLED = "true";
    assert.equal(youtubeSource.enabled(), false);
  });

  it("serves country regions only", () => {
    assert.equal(youtubeSource.supports("IN"), true);
    assert.equal(youtubeSource.supports("IN-UP"), false);
  });

  it("makes one chart request per region with the key", async () => {
    process.env.YOUTUBE_API_KEY = KEY;
    const urls: string[] = [];
    const impl = (async (url: string) => {
      urls.push(url);
      return new Response(fixture, { status: 200 });
    }) as unknown as typeof fetch;
    const signals = await youtubeSource.fetch(ctx(impl, "IN"));
    assert.equal(signals.length, 3);
    assert.equal(urls.length, 1);
    const u = new URL(urls[0]);
    assert.equal(u.origin + u.pathname, "https://www.googleapis.com/youtube/v3/videos");
    assert.equal(u.searchParams.get("chart"), "mostPopular");
    assert.equal(u.searchParams.get("regionCode"), "IN");
    assert.equal(u.searchParams.get("part"), "snippet,statistics");
    assert.equal(u.searchParams.get("maxResults"), "25");
    assert.equal(u.searchParams.get("key"), KEY);
  });

  it("does not leak the key in errors", async () => {
    process.env.YOUTUBE_API_KEY = KEY;
    const forbidden = (async () => new Response("quotaExceeded", { status: 403 })) as unknown as typeof fetch;
    await assert.rejects(
      () => youtubeSource.fetch(ctx(forbidden)),
      (err: Error) => {
        assert.match(err.message, /youtube returned HTTP 403/);
        assert.ok(!err.message.includes(KEY), "message has no key");
        assert.ok(!String(err.stack).includes(KEY), "stack has no key");
        return true;
      },
    );
  });

  it("reports rate limiting so the fetcher backs off", async () => {
    process.env.YOUTUBE_API_KEY = KEY;
    const limited = (async () => new Response("", { status: 429 })) as unknown as typeof fetch;
    await assert.rejects(() => youtubeSource.fetch(ctx(limited)), SourceRateLimitedError);
  });
});
