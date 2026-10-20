/** Hashtag scrapers: parsing saved real responses (fetched 2026-10-20) and the pool's fail-soft caching. No network. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, it } from "node:test";
import { clearHashtagCache, scrapeHashtagPool } from "../src/lib/hashtags";
import { extractHashtags, normaliseTag } from "../src/lib/hashtags/normalise";
import { parseBestHashtags, parseTrends24 } from "../src/lib/hashtags/sources";

const fixture = (name: string) => readFileSync(path.join(import.meta.dirname, "fixtures", name), "utf8");

describe("hashtag normalising", () => {
  it("strips # and punctuation, keeps other scripts", () => {
    assert.equal(normaliseTag("#Dentist!"), "dentist");
    assert.equal(normaliseTag("#विजयादशमी"), "विजयादशमी");
    assert.deepEqual(extractHashtags("Love #Smile and #smile, #2024 #a #दशहरा"), ["smile", "दशहरा"]);
  });
});

describe("best-hashtags.com", () => {
  it("parses every panel with its competition tier", () => {
    const tags = parseBestHashtags(fixture("best-hashtags-dentist.html"), "dentist");
    assert.equal(tags.length, 29, "30 listed; the medium panel repeats #dentist");
    assert.deepEqual(tags.filter((t) => t.tier === "top").slice(0, 3).map((t) => t.tag), ["dentist", "dentistry", "dental"]);
    assert.ok(tags.some((t) => t.tier === "easy" && t.tag === "orthodontist"));
    assert.ok(tags.every((t) => t.source === "best_hashtags" && t.keyword === "dentist"));
  });
  it("returns nothing for a page without panels", () => {
    assert.deepEqual(parseBestHashtags("<html>blocked</html>", "x"), []);
  });
});

describe("trends24.in", () => {
  it("reads only #tags from the newest card, in order", () => {
    const tags = parseTrends24(fixture("trends24-india.html"));
    assert.ok(tags.length > 5);
    assert.ok(tags.every((t) => t.tier === "trending" && t.source === "trends24" && !t.tag.startsWith("#")));
    assert.deepEqual(tags.map((t) => t.rank), tags.map((_, i) => i));
    assert.ok(!tags.some((t) => t.tag.includes(" ")), "plain topics like '5000 mAh' are not hashtags");
  });
});

describe("scrapeHashtagPool", () => {
  beforeEach(() => clearHashtagCache());
  const page = (url: string) => (url.includes("best-hashtags") ? fixture("best-hashtags-dentist.html") : fixture("trends24-india.html"));

  it("merges industry and trending tags, and caches per keyword", async () => {
    let calls = 0;
    const fakeFetch = (async (url: string) => {
      calls++;
      return new Response(page(url));
    }) as unknown as typeof fetch;
    const req = { keywords: ["Dentist"], region: "IN-UP", fetch: fakeFetch };
    const pool = await scrapeHashtagPool(req);
    assert.ok(pool.some((t) => t.source === "best_hashtags") && pool.some((t) => t.source === "trends24"));
    await scrapeHashtagPool(req);
    assert.equal(calls, 2, "second call served from cache");
  });

  it("survives a failing source and does not cache emptiness", async () => {
    const fakeFetch = (async (url: string) => (url.includes("trends24") ? new Response("", { status: 503 }) : new Response(page(url)))) as unknown as typeof fetch;
    const pool = await scrapeHashtagPool({ keywords: ["dentist"], region: "IN", fetch: fakeFetch });
    assert.ok(pool.length > 0 && pool.every((t) => t.source === "best_hashtags"));
  });
});
