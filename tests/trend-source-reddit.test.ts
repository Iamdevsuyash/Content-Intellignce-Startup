/** Reddit trend source: parsing a saved hot feed and the fetch loop (no network). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { INDUSTRIES } from "../src/lib/types";
import { createRedditSource, INDUSTRY_SUBREDDITS, parseRedditAtom, redditSource } from "../src/lib/trends/sources/reddit";
import { SourceRateLimitedError } from "../src/lib/trends/sources/types";
import type { TopicQuery } from "../src/lib/trends/topics";

const feed = readFileSync(path.join(import.meta.dirname, "fixtures", "reddit-hot.xml"), "utf8");
const now = new Date("2026-10-14T14:00:00Z");

describe("Reddit hot feed", () => {
  it("parses a real r/dentistry feed (fetched 2026-10-14)", () => {
    const signals = parseRedditAtom(feed, "IN", "healthcare-dental", now);
    assert.deepEqual(
      signals.map((s) => s.title),
      ["When will the Hygiene market improve?", "Best autoclave sterilizer?", "Oil leaking from handpeaces", "Anyone make the transition from private practice to an FQHC?"],
      "the old pinned AMA and the [Weekly] thread are dropped",
    );
    const [first] = signals;
    assert.equal(first.source, "reddit");
    assert.equal(first.kind, "news");
    assert.equal(first.region, "IN");
    assert.equal(first.topic, "healthcare-dental");
    assert.equal(first.traffic, 0);
    assert.equal(first.key, "hygiene improve market when will");
    assert.deepEqual(first.newsItems, [{ title: first.title, url: "https://www.reddit.com/r/Dentistry/comments/1x5mqtm/when_will_the_hygiene_market_improve/", source: "r/Dentistry" }]);
  });

  it("skips recurring threads and decodes entities", () => {
    const entry = (title: string, published = "2026-10-14T10:00:00+00:00") =>
      `<entry><title>${title}</title><link href="https://www.reddit.com/r/Fitness/comments/abc/x/" /><published>${published}</published></entry>`;
    const xml = `<feed>${[
      entry("Daily Discussion Thread"),
      entry("Monthly Megathread: gear"),
      entry("Weekly Q&amp;A"),
      entry("Squats &amp; deadlifts: &quot;heavy&quot; days"),
    ].join("")}</feed>`;
    assert.deepEqual(parseRedditAtom(xml, "IN", "fitness", now).map((s) => s.title), ['Squats & deadlifts: "heavy" days']);
  });

  it("keeps posts with no readable date and caps each subreddit at 8", () => {
    const entry = (i: number, sub = "Fitness") => `<entry><title>Post ${i} about lifting</title><link href="https://www.reddit.com/r/${sub}/comments/${i}/x/" /></entry>`;
    const xml = `<feed>${Array.from({ length: 12 }, (_, i) => entry(i)).join("")}${entry(99, "yoga")}</feed>`;
    const signals = parseRedditAtom(xml, "IN", "fitness", now);
    assert.equal(signals.filter((s) => s.newsItems[0].source === "r/Fitness").length, 8);
    assert.equal(signals.filter((s) => s.newsItems[0].source === "r/yoga").length, 1);
  });

  it("tolerates junk", () => {
    assert.deepEqual(parseRedditAtom("<html>Too Many Requests</html>", "IN", "fitness", now), []);
    assert.deepEqual(parseRedditAtom("", "IN", "fitness", now), []);
    assert.deepEqual(parseRedditAtom("<feed><entry><title></title></entry><entry><title>No link</title></entry></feed>", "IN", "fitness", now), []);
  });
});

describe("Reddit source config", () => {
  it("names communities for every industry", () => {
    for (const { value } of INDUSTRIES) assert.ok(INDUSTRY_SUBREDDITS[value]?.length, `${value} has subreddits`);
  });

  it("serves country regions, and is off until opted into", () => {
    assert.equal(redditSource.id, "reddit");
    assert.ok(redditSource.supports("IN"));
    assert.ok(!redditSource.supports("IN-UP"));
    assert.ok(!redditSource.enabled(), "Reddit's terms need written approval for commercial use");
    process.env.TRENDS_REDDIT_ENABLED = "true";
    assert.ok(redditSource.enabled());
    delete process.env.TRENDS_REDDIT_ENABLED;
  });
});

describe("Reddit fetching", () => {
  afterEach(() => {
    delete process.env.TRENDS_REDDIT_MAX_REQUESTS;
  });

  // Three subreddits in order: dentistry, IndianSkincareAddicts, SkincareAddiction.
  const topics: TopicQuery[] = [
    { topic: "healthcare-dental", terms: ["dental"], places: [] },
    { topic: "healthcare-skin", terms: ["skin"], places: [] },
  ];
  /** Answers each request with the next status/body; counts calls. */
  const stubFetch = (responses: [number, string][]) => {
    const calls: string[] = [];
    const impl = (async (url: string) => {
      calls.push(url);
      const [status, body] = responses[calls.length - 1] ?? [200, "<feed/>"];
      return new Response(body, { status });
    }) as unknown as typeof fetch;
    return { impl, calls };
  };
  const ctx = (fetchImpl: typeof fetch, deadline = Date.now() + 60_000) => ({ region: "IN", topics, now, fetch: fetchImpl, deadline });

  it("asks for one subreddit per run by default, tagged with its industry", async () => {
    const { impl, calls } = stubFetch([[200, feed]]);
    const signals = await createRedditSource(0).fetch(ctx(impl));
    assert.equal(calls.length, 1);
    assert.match(calls[0], /^https:\/\/www\.reddit\.com\/r\/[A-Za-z]+\/hot\.rss\?limit=15$/);
    assert.equal(signals.length, 4);
    assert.ok(signals.every((s) => s.topic === "healthcare-dental" || s.topic === "healthcare-skin"));
  });

  it("rotates through the subreddits as the run window advances", async () => {
    const seen = new Set<string>();
    for (let window = 0; window < 3; window++) {
      const { impl, calls } = stubFetch([[200, feed]]);
      await createRedditSource(0).fetch({ ...ctx(impl), now: new Date(now.getTime() + window * 3 * 3_600_000) });
      seen.add(calls[0]);
    }
    assert.equal(seen.size, 3, "three consecutive windows visit three different subreddits");
  });

  it("honours the request cap", async () => {
    process.env.TRENDS_REDDIT_MAX_REQUESTS = "2";
    const { impl, calls } = stubFetch([]);
    await createRedditSource(0).fetch(ctx(impl));
    assert.equal(calls.length, 2);
    process.env.TRENDS_REDDIT_MAX_REQUESTS = "10";
    const more = stubFetch([]);
    await createRedditSource(0).fetch(ctx(more.impl));
    assert.equal(more.calls.length, 3, "never more than the configured subreddits");
  });

  it("skips a subreddit that answers 403 and carries on", async () => {
    process.env.TRENDS_REDDIT_MAX_REQUESTS = "3";
    const { impl, calls } = stubFetch([[403, "Blocked"], [200, feed], [404, "Not found"]]);
    const signals = await createRedditSource(0).fetch(ctx(impl));
    assert.equal(calls.length, 3);
    assert.equal(signals.length, 4);
    assert.ok(signals.every((s) => s.topic === "healthcare-skin"));
  });

  it("throws the last error when every subreddit fails", async () => {
    process.env.TRENDS_REDDIT_MAX_REQUESTS = "2";
    const { impl } = stubFetch([[403, "Blocked"], [404, "Not found"]]);
    await assert.rejects(createRedditSource(0).fetch(ctx(impl)), /HTTP 404/);
  });

  it("keeps earlier results when a later request is rate limited", async () => {
    process.env.TRENDS_REDDIT_MAX_REQUESTS = "3";
    const { impl, calls } = stubFetch([[200, feed], [429, "Too Many Requests"], [200, feed]]);
    const signals = await createRedditSource(0).fetch(ctx(impl));
    assert.equal(calls.length, 2, "stops after the 429");
    assert.equal(signals.length, 4);
  });

  it("reports a rate limit on the first request", async () => {
    const { impl } = stubFetch([[429, "Too Many Requests"]]);
    await assert.rejects(createRedditSource(0).fetch(ctx(impl)), SourceRateLimitedError);
  });

  it("does not start a request that could run past the deadline", async () => {
    process.env.TRENDS_REDDIT_MAX_REQUESTS = "3";
    const { impl, calls } = stubFetch([[200, feed]]);
    const signals = await createRedditSource(0).fetch(ctx(impl, Date.now() + 5_000));
    assert.equal(calls.length, 1);
    assert.equal(signals.length, 4);
  });

  it("does nothing when no industry has subreddits", async () => {
    const { impl, calls } = stubFetch([]);
    assert.deepEqual(await createRedditSource(0).fetch({ ...ctx(impl), topics: [] }), []);
    assert.equal(calls.length, 0);
  });
});
