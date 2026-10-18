import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { generationInputSchema } from "../src/lib/pipeline/input";
import { mockScript } from "../src/lib/pipeline/stages/script";
import { mergeTrendHashtags } from "../src/lib/pipeline/trend";
import { resetTrendStore } from "../src/lib/trend-intel/store";
import { clearTrendCache, extractHashtags, normaliseTitle, parseCount } from "../src/lib/trend-intel/http";
import { parseLocation } from "../src/lib/trend-intel/location";
import { matchTrendsToBusiness, mockMatch } from "../src/lib/trend-intel/match";
import { cleanSubject, ideaFor } from "../src/lib/trend-intel/playbook";
import { keywordRelevance, rankSignals, safetyCheck, selectCandidates } from "../src/lib/trend-intel/rank";
import { matchToGenerationInput, scanTrends } from "../src/lib/trend-intel/service";
import { parseNewsRss, parseSuggest, parseTrendsRss } from "../src/lib/trend-intel/sources/google";
import { parseBestHashtags, parseBestHashtagsCopyList } from "../src/lib/trend-intel/sources/instagram";
import { describeConditions } from "../src/lib/trend-intel/sources/local-conditions";
import { parseImgflip } from "../src/lib/trend-intel/sources/memes";
import { parseRedditRss } from "../src/lib/trend-intel/sources/reddit";
import { parseGetDayTrends, parseTrends24 } from "../src/lib/trend-intel/sources/x";
import { collectShorts } from "../src/lib/trend-intel/sources/youtube";
import type { RankedTrend, ResolvedLocation, TrendSignal } from "../src/lib/trend-intel/types";
import { businessKeywords, resolveIndustry, seedHashtagsFor } from "../src/lib/trend-intel/vocabulary";
import { DEFAULT_BRAND, DEFAULT_DETAILS, type Workspace } from "../src/lib/types";

// Never touch a real database from tests, even when .env sets DATABASE_URL.
process.env.SITARE_FORCE_STATIC = "true";

const NOW = "2026-10-07T10:00:00.000Z";
const CITY = { level: "city" as const, name: "Varanasi" };
const COUNTRY = { level: "country" as const, name: "India" };

const workspace: Workspace = {
  id: "ws_test",
  name: "Kashi Smile Dental Studio",
  industry: "healthcare-dental",
  location: "Varanasi, Uttar Pradesh",
  description: "Family dental studio near Lanka",
  handle: "@kashismile",
  followers: 0,
  platforms: ["instagram"],
  timezone: "Asia/Kolkata",
  plan: "growth",
  brand: { ...DEFAULT_BRAND, services: ["teeth whitening", "braces"], usp: "Painless treatment with transparent pricing", tone: "friendly" },
  details: structuredClone(DEFAULT_DETAILS),
};
const location: ResolvedLocation = { city: "Varanasi", region: "Uttar Pradesh", regionCode: "IN-UP", country: "IN", countryName: "India", hl: "en-IN", latitude: 25.3, longitude: 83 };

function signal(p: Partial<TrendSignal> & Pick<TrendSignal, "source" | "title">): TrendSignal {
  return { id: `${p.source}:${normaliseTitle(p.title)}`, kind: "topic", hashtags: [], locality: COUNTRY, metrics: {}, fetchedAt: NOW, ...p };
}

/* ------------------------------------------------------------------------------------------ */

describe("trend-intel helpers", () => {
  it("parses counts the way Indian sites print them", () => {
    assert.equal(parseCount("27 lakh views"), 2_700_000);
    assert.equal(parseCount("2.6 lakh views"), 260_000);
    assert.equal(parseCount("5.8K views"), 5_800);
    assert.equal(parseCount("1.2M"), 1_200_000);
    assert.equal(parseCount("2,000+"), 2_000);
    assert.equal(parseCount("1 crore"), 10_000_000);
    assert.equal(parseCount(undefined), undefined);
  });

  it("extracts hashtags in any script and normalises camel-case titles", () => {
    assert.deepEqual(extractHashtags("Smile #DentalCare #दांत #dentalcare"), ["dentalcare", "दांत"]);
    assert.equal(normaliseTitle("#MondayMotivation!"), "monday motivation");
  });

  it("resolves Indian cities to their state code offline", () => {
    const loc = parseLocation("Varanasi, Uttar Pradesh");
    assert.equal(loc.city, "Varanasi");
    assert.equal(loc.regionCode, "IN-UP");
    assert.equal(parseLocation("Lucknow").regionCode, "IN-UP");
    assert.equal(parseLocation("Pune, Maharashtra, India").regionCode, "IN-MH");
    const typed = parseLocation("<kolkata, westbengal");
    assert.equal(typed.city, "Kolkata");
    assert.equal(typed.region, "West Bengal");
    assert.equal(typed.regionCode, "IN-WB");
  });

  it("accepts everyday business names as industries", () => {
    const derm = resolveIndustry("Dermatologist")!;
    assert.equal(derm.industry, "healthcare-clinic");
    assert.ok(derm.services.includes("acne treatment"));
    assert.equal(resolveIndustry("dentists")?.industry, "healthcare-dental");
    assert.equal(resolveIndustry("healthcare-dental")?.industry, "healthcare-dental");
    assert.equal(resolveIndustry("plumber"), null);
    const ws = { ...workspace, industry: "healthcare-clinic" as const, brand: { ...workspace.brand, services: derm.services } };
    assert.deepEqual(seedHashtagsFor(ws).slice(0, 2), ["dermatology", "acnetreatment"]);
  });
});

describe("source parsers", () => {
  it("Google Trends RSS: title, traffic, picture and first news item", () => {
    const xml = `<rss><channel><item><title>weather kanpur</title><ht:approx_traffic>2000+</ht:approx_traffic><ht:picture>https://img/x.jpg</ht:picture><ht:picture_source>Amar Ujala</ht:picture_source><pubDate>Wed, 7 Oct 2026 04:10:00 -0700</pubDate><ht:news_item><ht:news_item_title>Rain alert</ht:news_item_title><ht:news_item_url>https://news/1</ht:news_item_url></ht:news_item></item><item><title>sebi</title><ht:approx_traffic>100+</ht:approx_traffic></item></channel></rss>`;
    const [a, b] = parseTrendsRss(xml, { level: "region", name: "Uttar Pradesh" }, NOW);
    assert.equal(a.title, "weather kanpur");
    assert.equal(a.metrics.searches, 2000);
    assert.equal(a.metrics.rank, 1);
    assert.equal(a.summary, "Rain alert");
    assert.equal(a.url, "https://news/1");
    assert.equal(a.imageCredit, "Amar Ujala");
    assert.equal(b.metrics.rank, 2);
  });

  it("Google News RSS: strips the publisher suffix", () => {
    const xml = `<rss><item><title>Gold Rate Today in Varanasi - Business Today</title><link>https://news.google.com/a</link><source url="x">Business Today</source><pubDate>Tue, 06 Oct 2026 03:20:01 GMT</pubDate></item></rss>`;
    const [s] = parseNewsRss(xml, "google-news", CITY, NOW);
    assert.equal(s.title, "Gold Rate Today in Varanasi");
    assert.equal(s.kind, "news");
    assert.equal(s.imageCredit, "Business Today");
  });

  it("Google Suggest JSON", () => {
    assert.deepEqual(parseSuggest(["q", ["dentist varanasi", "dentist varanasi lanka"]]), ["dentist varanasi", "dentist varanasi lanka"]);
    assert.deepEqual(parseSuggest({}), []);
  });

  it("Reddit Atom feed: subreddit locality and preview image", () => {
    const xml = `<feed><entry><category term="varanasi" label="r/varanasi"/><content type="html">&lt;p&gt;Ghats at dawn&lt;/p&gt; submitted by x</content><link href="https://www.reddit.com/r/varanasi/comments/1/" /><published>2026-10-06T03:03:53+00:00</published><title>Varanasi/Banaras/काशी</title><media:thumbnail url="https://preview.redd.it/abc.jpg" /></entry><entry><category term="memes"/><content type="html">x</content><title>Funny</title></entry></feed>`;
    const [a, b] = parseRedditRss(xml, { locality: { varanasi: CITY }, kind: "topic" }, NOW);
    assert.equal(a.title, "Varanasi/Banaras/काशी");
    assert.deepEqual(a.locality, CITY);
    assert.equal(a.imageUrl, "https://preview.redd.it/abc.jpg");
    assert.match(a.summary ?? "", /r\/varanasi: Ghats at dawn/);
    assert.equal(b.locality.level, "global");
  });

  it("trends24: rank from the newest hour, persistence from all hours", () => {
    const card = (names: string[]) => `<ol class=trend-card__list>${names.map((n) => `<li><span class=trend-name><a href="#" class=trend-link>${n}</a><span class=tweet-count data-count=""></span></span></li>`).join("")}</ol>`;
    const html = card(["#Diwali", "Cricket"]) + card(["#Diwali"]) + card(["#Diwali", "Old"]);
    const [diwali, cricket] = parseTrends24(html, COUNTRY, NOW);
    assert.equal(diwali.title, "#Diwali");
    assert.equal(diwali.kind, "hashtag");
    assert.deepEqual(diwali.hashtags, ["diwali"]);
    assert.equal(diwali.metrics.persistenceHours, 3);
    assert.equal(cricket.metrics.rank, 2);
    assert.equal(parseTrends24("<html></html>", COUNTRY, NOW).length, 0);
  });

  it("getdaytrends table", () => {
    const html = `<table><tr><th>1</th><td class="main"><a href="/india/trend/%23IPL/">#IPL</a></td></tr><tr><td class="main"><a class="string" href="/india/trend/Mani/">Mani</a></td></tr></table>`;
    assert.deepEqual(parseGetDayTrends(html, COUNTRY, NOW).map((s) => s.title), ["#IPL", "Mani"]);
  });

  it("YouTube ytInitialData: Shorts lockups and video renderers", () => {
    const data = {
      contents: [
        {
          shortsLockupViewModel: {
            entityId: "shorts-shelf-item-abc",
            accessibilityText: "Braces cost #dentist, 2.6 lakh views – play Short",
            onTap: { innertubeCommand: { reelWatchEndpoint: { videoId: "abc" } } },
            overlayMetadata: { primaryText: { content: "Braces cost #dentist" }, secondaryText: { content: "2.6 lakh views" } },
          },
        },
        { videoRenderer: { videoId: "xyz", title: { runs: [{ text: "Dental tips" }] }, viewCountText: { simpleText: "12K views" } } },
      ],
    };
    const shorts = collectShorts(data);
    assert.equal(shorts.length, 2);
    assert.deepEqual(shorts[0], { videoId: "abc", title: "Braces cost #dentist", views: 260_000, thumbnail: "https://i.ytimg.com/vi/abc/oar2.jpg" });
    assert.equal(shorts[1].views, 12_000);
  });

  it("best-hashtags tables and copy list", () => {
    const html = `<p1> #dentist #dentistry #smile</p1><table><tbody><tr>\n<td>1</td>\n<td><a href="hashtag/health/">#health</a></td>\n<td>145,822,609</td>\n</tr><tr><td>2</td><td><a href="hashtag/smile/">#smile</a></td><td>9,842,090</td></tr></tbody></table>`;
    assert.deepEqual(parseBestHashtags(html), [
      { tag: "health", posts: 145_822_609 },
      { tag: "smile", posts: 9_842_090 },
    ]);
    assert.deepEqual(parseBestHashtagsCopyList(html), ["dentist", "dentistry", "smile"]);
  });

  it("imgflip templates", () => {
    const [m] = parseImgflip({ success: true, data: { memes: [{ id: "181913649", name: "Drake Hotline Bling", url: "https://i.imgflip.com/30b1gx.jpg", box_count: 2 }] } }, NOW);
    assert.equal(m.kind, "meme");
    assert.equal(m.format, "meme template, 2 panels");
    assert.equal(m.imageUrl, "https://i.imgflip.com/30b1gx.jpg");
  });

  it("local conditions: only notable weather and air quality become signals", () => {
    const daily = (max: number[], rain: number[]) => ({ time: ["a", "b", "c"], temperature_2m_max: max, temperature_2m_min: [22, 22, 22], precipitation_sum: rain, uv_index_max: [5, 5, 5] });
    const july = new Date("2026-07-10T00:00:00Z");
    const calm = describeConditions("Varanasi", { daily: daily([30, 30, 29], [0, 0, 0]) }, { current: { us_aqi: 60 } }, july);
    assert.deepEqual(calm.map((c) => c.title), ["Monsoon season"]);
    const bad = describeConditions("Varanasi", { daily: daily([41, 42, 40], [0, 0, 0]) }, { current: { us_aqi: 158, pm2_5: 56 } }, july);
    assert.ok(bad.some((c) => c.title === "Heatwave in Varanasi: up to 42°C"));
    assert.ok(bad.some((c) => c.title === "Air quality is unhealthy in Varanasi (AQI 158)"));
  });
});

/* ------------------------------------------------------------------------------------------ */

describe("ranking and safety", () => {
  it("never offers tragedies, crime, politics or communal topics", () => {
    assert.equal(safetyCheck("Inquiry begins into BHU Trauma Centre wrong-surgery case").safe, false);
    assert.equal(safetyCheck("PM Modi rally reaches Varanasi").reason, "politics");
    assert.equal(safetyCheck("Road widening: sites demolished in Muslim-majority locality").safe, false);
    assert.equal(safetyCheck("#CasteismitsDoneBro").safe, false);
    assert.equal(safetyCheck("Teeth whitening cost in Varanasi").safe, true);
    assert.equal(safetyCheck("Drinking water tips for summer").safe, true);
  });

  it("keyword relevance uses the business vocabulary", () => {
    const kw = businessKeywords(workspace);
    assert.ok(keywordRelevance("teeth whitening cost in varanasi", kw, "search", "healthcare-dental") >= 60);
    assert.equal(keywordRelevance("zimbabwe vs west indies", kw, "search", "healthcare-dental"), 0);
    assert.ok(keywordRelevance("Air quality is unhealthy", kw, "condition", "healthcare-dental") >= 55);
  });

  it("local signals outrank national ones of the same strength, and cross-platform trends get a bonus", () => {
    const ranked = rankSignals(
      [
        signal({ source: "google-trends", title: "national topic", metrics: { searches: 5000, rank: 1 }, locality: COUNTRY }),
        signal({ source: "google-trends", title: "local festival fair", metrics: { searches: 5000, rank: 2 }, locality: { level: "region", name: "UP" } }),
        signal({ source: "x", title: "#LocalFestivalFair", metrics: { rank: 1 }, hashtags: ["localfestivalfair"], locality: COUNTRY }),
      ],
      { keywords: [], industry: "healthcare-dental", now: Date.parse(NOW) },
    );
    const local = ranked.find((t) => t.signals.some((s) => s.title === "local festival fair"))!;
    assert.deepEqual([...local.sources].sort(), ["google-trends", "x"]);
    assert.equal(local.locality.level, "region");
    assert.ok(ranked[0] === local, "the corroborated regional trend ranks first");
  });

  it("does not merge a single hashtag into an unrelated long video title", () => {
    const ranked = rankSignals(
      [
        signal({ source: "instagram", kind: "hashtag", title: "#teethwhitening", locality: CITY, hashtags: ["teethwhitening"] }),
        signal({ source: "youtube-shorts", kind: "video", title: "Fix Gaps, Stains & Crooked Teeth | Dental Clinic in Indore for Veneers #teethwhitening", hashtags: ["teethwhitening"] }),
      ],
      { keywords: [], industry: "healthcare-dental", now: Date.parse(NOW) },
    );
    assert.equal(ranked.length, 2);
    assert.equal(ranked.find((t) => t.kind === "video")!.locality.level, "country");
  });

  it("candidates are safe and balanced across sources", () => {
    const words = ["braces", "floss", "implants", "veneers", "cavity", "gums", "whitening", "aligners", "sensitivity", "scaling"];
    const many = words.map((w, i) => signal({ source: "x", title: `#${w}`, metrics: { rank: i + 1 } }));
    const ranked = rankSignals([...many, signal({ source: "google-news", kind: "news", title: "Murder case in Varanasi", locality: CITY }), signal({ source: "local-conditions", kind: "condition", title: "Rainy days in Varanasi", locality: CITY, metrics: { intensity: 35 } })], {
      keywords: businessKeywords(workspace),
      industry: "healthcare-dental",
      now: Date.parse(NOW),
    });
    const picked = selectCandidates(ranked, 30, 6);
    assert.ok(picked.every((t) => t.safety.safe));
    assert.equal(picked.filter((t) => t.sources[0] === "x").length, 6);
    assert.ok(picked.some((t) => t.kind === "condition"));
  });
});

/* ------------------------------------------------------------------------------------------ */

function ranked(p: Partial<RankedTrend> & Pick<RankedTrend, "title" | "kind">): RankedTrend {
  return { id: `t:${p.title}`, score: 70, momentum: 70, locality: CITY, sources: ["google-suggest"], hashtags: [], safety: { safe: true }, relevance: 60, signals: [], ...p };
}

describe("playbook and matching", () => {
  const kw = businessKeywords(workspace);

  it("turns conditions and local searches into on-brand hooks within the headline limit", () => {
    const aqi = ideaFor(ranked({ title: "Air quality is unhealthy in Varanasi (AQI 157)", kind: "condition", sources: ["local-conditions"] }), workspace, "Varanasi", kw)!;
    assert.equal(aqi.hook, "Smoggy air? Your mouth notices too");
    assert.equal(aqi.format, "image");
    const cost = ideaFor(ranked({ title: "teeth whitening cost in varanasi", kind: "search" }), workspace, "Varanasi", kw)!;
    assert.equal(cost.hook, "Teeth whitening cost in Varanasi?");
    assert.equal(cost.format, "carousel");
    const area = ideaFor(ranked({ title: "dentist varanasi lanka", kind: "search" }), workspace, "Varanasi", kw)!;
    assert.equal(area.hook, "Looking for a dentist in Lanka?");
    for (const i of [aqi, cost, area]) assert.ok(i.hook.length <= 40, i.hook);

    const patna = { ...workspace, name: "Patna Family Clinic", industry: "healthcare-clinic" as const, location: "Patna, Bihar" };
    const pk = businessKeywords(patna);
    const fever = ideaFor(ranked({ title: "fever doctor in patna", kind: "search" }), patna, "Patna", pk)!;
    assert.ok(!/\bin in\b/.test(fever.hook), fever.hook);
    const day = ideaFor(ranked({ title: "5 tips for your health life style", kind: "video", sources: ["youtube-shorts"] }), patna, "Patna", pk)!;
    assert.notEqual(day.hook, "A real day at Patna");
  });

  it("skips unrelated and unsafe trends", () => {
    assert.equal(ideaFor(ranked({ title: "zimbabwe vs west indies", kind: "search", sources: ["google-trends"], relevance: 0 }), workspace, "Varanasi", kw), null);
    assert.equal(ideaFor(ranked({ title: "teeth", kind: "topic", safety: { safe: false, reason: "crime or legal case" } }), workspace, "Varanasi", kw), null);
  });

  it("cleans scraped titles into readable subjects", () => {
    assert.equal(cleanSubject("Kala Sa Kala |Braces Treatment Cost #trending #shorts"), "Kala Sa Kala");
    assert.equal(cleanSubject("🦷 RCT necessary hai? @clinic"), "RCT necessary hai?");
  });

  it("mock matching maps back to real trend ids and the matcher works without a model", async () => {
    const trends = [
      ranked({ title: "Air quality is unhealthy in Varanasi (AQI 157)", kind: "condition", sources: ["local-conditions"] }),
      ranked({ title: "teeth whitening cost in varanasi", kind: "search" }),
      ranked({ title: "zimbabwe vs west indies", kind: "search", relevance: 0 }),
    ];
    const keyed = trends.map((t, i) => ({ key: `T${i + 1}`, trend: t }));
    const mock = mockMatch(workspace, location, keyed);
    assert.deepEqual(mock.matches.map((m) => m.key).sort(), ["T1", "T2"]);

    const prev = process.env.AI_PROVIDER;
    process.env.AI_PROVIDER = "mock";
    try {
      const res = await matchTrendsToBusiness(workspace, location, trends);
      assert.equal(res.meta.mock, true);
      assert.ok(res.data.matches.every((m) => trends.some((t) => t.id === m.trendId)));
      assert.ok(res.data.matches[0].hashtags.includes("varanasi"));
    } finally {
      if (prev === undefined) delete process.env.AI_PROVIDER;
      else process.env.AI_PROVIDER = prev;
    }
  });

  it("a match becomes a valid generation request, and the mock script rides the trend", () => {
    const keyed = [{ key: "T1", trend: ranked({ title: "Air quality is unhealthy in Varanasi (AQI 157)", kind: "condition", sources: ["local-conditions"], url: "https://example.com/aqi" }) }];
    const m = mockMatch(workspace, location, keyed).matches[0];
    const match = { ...m, trendId: keyed[0].trend.id, title: keyed[0].trend.title, sources: keyed[0].trend.sources, url: keyed[0].trend.url, formatNotes: m.formatNotes };
    const input = matchToGenerationInput(match);
    const parsed = generationInputSchema.parse(input);
    assert.equal(parsed.trend?.hook, "Smoggy air? Your mouth notices too");

    const script = mockScript(workspace, input, "friendly");
    assert.equal(script.headline, "Smoggy air? Your mouth notices too");
    assert.equal(script.supportingLine, "Polluted air dries the mouth and irritates gums.");
    assert.ok(!script.hashtags.includes("polluted"), "no tags from the angle's words");
  });

  it("trend hashtags lead the post's tags, de-duplicated and capped", () => {
    const trend = { title: "x", angle: "a b c", hook: "h", localConnection: "", format: "image" as const, visualIdea: "v", hashtags: ["#Diwali", "festive", "smile"], sources: [] };
    assert.deepEqual(mergeTrendHashtags(["smile", "dentist"], trend), ["diwali", "festive", "smile", "dentist"]);
    assert.equal(mergeTrendHashtags(Array.from({ length: 20 }, (_, i) => `tag${i}`), trend).length, 12);
    assert.deepEqual(mergeTrendHashtags(["a1"], undefined), ["a1"]);
  });
});

/* ------------------------------------------------------------------------------------------ */

describe("scanTrends end to end (network stubbed)", () => {
  const realFetch = globalThis.fetch;
  const realWarn = console.warn;
  let prevProvider: string | undefined;

  beforeEach(() => {
    clearTrendCache();
    resetTrendStore();
    prevProvider = process.env.AI_PROVIDER;
    process.env.AI_PROVIDER = "mock";
    console.warn = () => {};
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    console.warn = realWarn;
    if (prevProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = prevProvider;
    clearTrendCache();
  });

  it("collects from every reachable source, reports broken ones, filters unsafe trends and matches the business", async () => {
    const xml = (body: string) => new Response(body, { headers: { "content-type": "application/xml" } });
    globalThis.fetch = (async (input: string | URL) => {
      const url = new URL(String(input));
      switch (url.host) {
        case "geocoding-api.open-meteo.com":
          return Response.json({ results: [{ name: "Varanasi", latitude: 25.3, longitude: 83, country_code: "IN", country: "India", admin1: "Uttar Pradesh" }] });
        case "api.open-meteo.com":
          return Response.json({ daily: { time: ["a"], temperature_2m_max: [31], temperature_2m_min: [22], precipitation_sum: [0], uv_index_max: [5] } });
        case "air-quality-api.open-meteo.com":
          return Response.json({ current: { us_aqi: 160, pm2_5: 60 } });
        case "trends.google.com":
          return xml(`<rss><item><title>murder case kanpur</title><ht:approx_traffic>5000+</ht:approx_traffic></item><item><title>dental camp varanasi</title><ht:approx_traffic>200+</ht:approx_traffic></item></rss>`);
        case "news.google.com":
          return xml(`<rss><item><title>Smile camp at Lanka draws families - Local Times</title><source>Local Times</source></item></rss>`);
        case "suggestqueries.google.com":
          return Response.json(["q", ["teeth whitening cost in varanasi", "dentist jobs varanasi"]]);
        case "trends24.in":
          return new Response(`<title>India trends</title><ol class=trend-card__list><li><a href="#" class=trend-link>#SmileDay</a></li></ol>`);
        default:
          return new Response("blocked", { status: 403 });
      }
    }) as typeof fetch;

    const result = await scanTrends(workspace, { enabledEnv: "x,reddit" });
    const status = Object.fromEntries(result.reports.map((r) => [r.source, r.status]));
    assert.equal(status["google-trends"], "ok");
    assert.equal(status["google-suggest"], "ok");
    assert.equal(status["local-conditions"], "ok");
    assert.equal(status.x, "ok");
    assert.equal(status.reddit, "error");
    assert.equal(result.location.regionCode, "IN-UP");
    assert.ok(result.trends.some((t) => t.title === "murder case kanpur" && !t.safety.safe));
    assert.ok(!result.trends.some((t) => t.title === "dentist jobs varanasi"), "job searches are dropped");
    assert.ok(result.matches.length >= 2);
    assert.ok(result.matches.every((m) => m.title !== "murder case kanpur"));
    assert.ok(result.matches.some((m) => m.hook === "Teeth whitening cost in Varanasi?"));
    assert.ok(result.matches.some((m) => m.sources.includes("local-conditions")));
  });
});
