/** Google News RSS source: parsing a saved response and fetching with a stubbed fetch (no network). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { normaliseKey } from "../src/lib/trends/normalise";
import { googleNewsSource, parseGoogleNewsRss } from "../src/lib/trends/sources/google-news";
import { SourceRateLimitedError } from "../src/lib/trends/sources/types";
import type { TopicQuery } from "../src/lib/trends/topics";

const fixture = readFileSync(path.join(import.meta.dirname, "fixtures", "google-news-rss-search.xml"), "utf8");

describe("Google News RSS", () => {
  it("parses a real search feed (restaurant when:2d, IN, fetched 2026-10-14)", () => {
    const signals = parseGoogleNewsRss(fixture, "IN", "restaurant", "en-IN");
    assert.equal(signals.length, 4, "duplicate title and the item without a title are dropped");
    const [first, second] = signals;
    assert.equal(first.title, "India’s best restaurant: how to plan a trip to NAAR", "outlet suffix stripped");
    assert.equal(first.newsItems[0].source, "Condé Nast Traveller India");
    assert.match(first.newsItems[0].url, /^https:\/\/news\.google\.com\/rss\/articles\//);
    assert.equal(first.source, "google_news");
    assert.equal(first.kind, "news");
    assert.equal(first.topic, "restaurant");
    assert.equal(first.region, "IN");
    assert.equal(first.language, "en");
    assert.equal(first.traffic, 0);
    assert.equal(first.key, normaliseKey(first.title));
    assert.equal(second.newsItems[0].source, "The Times of India");
    assert.ok(!second.title.endsWith("The Times of India"));
  });

  it("splits the outlet off the title when there is no <source> element", () => {
    const xml = `<rss><channel><item><title>Free check-up camp - held - Local Daily</title><link>https://x.in/a</link></item></channel></rss>`;
    const [s] = parseGoogleNewsRss(xml, "IN", "healthcare-dental");
    assert.equal(s.title, "Free check-up camp - held");
    assert.equal(s.newsItems[0].source, "Local Daily");
  });

  it("caps items per query and tolerates junk", () => {
    const items = Array.from({ length: 15 }, (_, i) => `<item><title>Story number ${i} about food - Daily</title><link>https://x.in/${i}</link></item>`).join("");
    assert.equal(parseGoogleNewsRss(`<rss><channel>${items}</channel></rss>`, "IN", "restaurant").length, 10);
    assert.deepEqual(parseGoogleNewsRss("<html>not a feed</html>", "IN", "restaurant"), []);
  });

  describe("fetching", () => {
    const topics: TopicQuery[] = [
      { topic: "fitness", terms: ["gym"], places: [] },
      { topic: "restaurant", terms: ["bakery", "street food"], places: [] },
    ];
    const feed = (title: string) => `<rss><channel><item><title>${title} - Daily</title><link>https://x.in/${encodeURIComponent(title)}</link></item></channel></rss>`;
    const stubFetch = (responses: [number, string][]) => {
      const calls: string[] = [];
      const impl = (async (url: string) => {
        calls.push(url);
        const [status, body] = responses[calls.length - 1] ?? [200, "<rss/>"];
        return new Response(body, { status });
      }) as unknown as typeof fetch;
      return { impl, calls };
    };
    const ctx = (fetchImpl: typeof fetch, deadline = Date.now() + 60_000) => ({ region: "IN", topics, now: new Date(), fetch: fetchImpl, deadline });

    it("queries each industry's terms for the last 2 days in the country edition", async () => {
      const { impl, calls } = stubFetch([[200, feed("Gym opens")], [200, feed("Bakery week")]]);
      const signals = await googleNewsSource.fetch(ctx(impl));
      assert.equal(calls.length, 2);
      assert.match(decodeURIComponent(calls[0]), /q=gym when:2d&hl=en-IN&gl=IN&ceid=IN:en/);
      assert.match(decodeURIComponent(calls[1]), /q=\(bakery OR "street food"\) when:2d/);
      assert.deepEqual(signals.map((s) => [s.title, s.topic]), [["Gym opens", "fitness"], ["Bakery week", "restaurant"]]);
    });

    it("keeps earlier results when a later query is rate limited", async () => {
      const { impl, calls } = stubFetch([[200, feed("Gym opens")], [429, "slow down"]]);
      const signals = await googleNewsSource.fetch(ctx(impl));
      assert.equal(calls.length, 2);
      assert.deepEqual(signals.map((s) => s.title), ["Gym opens"]);
    });

    it("reports a rate limit on the first query", async () => {
      const { impl } = stubFetch([[429, "slow down"]]);
      await assert.rejects(googleNewsSource.fetch(ctx(impl)), SourceRateLimitedError);
    });

    it("does not start a query that could run past the deadline", async () => {
      const { impl, calls } = stubFetch([[200, feed("Gym opens")], [200, feed("Bakery week")]]);
      const signals = await googleNewsSource.fetch(ctx(impl, Date.now() + 5_000));
      assert.equal(calls.length, 1);
      assert.equal(signals.length, 1);
    });

    it("serves country regions only", () => {
      assert.ok(googleNewsSource.supports("IN"));
      assert.ok(!googleNewsSource.supports("IN-UP"));
    });
  });
});
