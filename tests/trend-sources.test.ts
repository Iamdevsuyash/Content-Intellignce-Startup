/** Trend source adapters: parsing saved responses (no network). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { parseCalendarificHolidays } from "../src/lib/trends/sources/calendarific";
import { parseGdeltArticles } from "../src/lib/trends/sources/gdelt";
import { parseGoogleTrendsRss, parseTraffic } from "../src/lib/trends/sources/google-trends-rss";

const fixture = (name: string) => readFileSync(path.join(import.meta.dirname, "fixtures", name), "utf8");

describe("Google Trends RSS", () => {
  it("parses a real Trending Now feed (geo=IN, fetched 2026-10-06)", () => {
    const signals = parseGoogleTrendsRss(fixture("google-trends-rss-in.xml"), "IN");
    assert.equal(signals.length, 3);
    const [first, second] = signals;
    assert.equal(first.title, "michael olise");
    assert.equal(first.key, "michael olise");
    assert.equal(first.traffic, 500);
    assert.equal(first.kind, "topic");
    assert.equal(first.region, "IN");
    assert.equal(first.newsItems.length, 3);
    assert.equal(first.newsItems[0].title, "Leboeuf: France's Olise is 'above everyone' right now", "XML entities decoded");
    assert.equal(first.newsItems[0].source, "ESPN India");
    assert.match(first.imageUrl ?? "", /^https:\/\//);
    assert.ok(!second.key.includes("vs"), "stopwords dropped from keys");
  });

  it("reads traffic buckets and tolerates junk", () => {
    assert.equal(parseTraffic("10,000+"), 10000);
    assert.equal(parseTraffic(""), 0);
    assert.deepEqual(parseGoogleTrendsRss("<html>not a feed</html>", "IN"), []);
  });
});

describe("GDELT DOC 2.0", () => {
  it("turns articles into news signals tagged with the industry", () => {
    const body = JSON.stringify({
      articles: [
        { url: "https://example.in/a", title: "Free dental check-up camp held in Varanasi", seendate: "20261006T080000Z", socialimage: "https://example.in/a.jpg", domain: "example.in", language: "English", sourcecountry: "India" },
        { url: "https://example.in/b", title: "", domain: "example.in" },
      ],
    });
    const [s, ...rest] = parseGdeltArticles(body, "IN", "healthcare-dental");
    assert.equal(rest.length, 0, "articles without a title are skipped");
    assert.equal(s.kind, "news");
    assert.equal(s.topic, "healthcare-dental");
    assert.equal(s.language, "english");
    assert.deepEqual(s.newsItems, [{ title: "Free dental check-up camp held in Varanasi", url: "https://example.in/a", source: "example.in" }]);
  });

  it("returns nothing for GDELT's plain-text errors", () => {
    assert.deepEqual(parseGdeltArticles("Please limit requests to one every 5 seconds", "IN", "fitness"), []);
  });
});

describe("Calendarific", () => {
  it("keeps holidays inside the lookahead window as seasonal signals", () => {
    const body = JSON.stringify({
      response: {
        holidays: [
          { name: "Dussehra", date: { iso: "2026-10-20" }, type: ["Gazetted Holiday"] },
          { name: "Diwali", date: { iso: "2026-11-08T00:00:00" }, type: ["Gazetted Holiday"] },
          { name: "Republic Day", date: { iso: "2027-01-26" }, type: ["National holiday"] },
          { name: "Gandhi Jayanti", date: { iso: "2026-10-02" }, type: ["National holiday"] },
        ],
      },
    });
    const signals = parseCalendarificHolidays(body, "IN-UP", new Date("2026-10-06T00:00:00Z"), new Date("2026-12-05T00:00:00Z"));
    assert.deepEqual(signals.map((s) => s.title), ["Dussehra", "Diwali"]);
    assert.equal(signals[1].eventDate, "2026-11-08");
    assert.equal(signals[1].key, "diwali 2026-11-08");
    assert.equal(signals[0].kind, "seasonal");
  });
});
