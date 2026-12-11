/**
 * Famous Indian meme suggestions for the Video Studio: the format catalogue, reading the week's hot posts from
 * Indian meme communities (offline, with a fake fetch), ranking for a business, and putting a suggested caption on
 * the editor's caption-bar meme card.
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { insertMeme } from "../src/lib/editor/meme-parts";
import { composeMeme } from "../src/lib/editor/meme-templates";
import { MEME_FORMATS, type MemeLanguage } from "../src/lib/editor/memes/catalogue";
import { editPlanSchema } from "../src/lib/editor/types";
import { fillCaptions, hasPhrase, MEME_CAPTION_MAX, MEME_ITEM_MAX, recommendMemes, sightingsFor, topSightings } from "../src/lib/editor/memes/recommend";
import { CACHE_TTL_MS, FAILURE_BACKOFF_MS, fetchMemeTrending, getMemeTrending, MEME_SUBREDDITS, memeTitleSafe, parseMemeFeed, resetMemeTrendingCache, type MemeSighting } from "../src/lib/editor/memes/trending";

const entry = (title: string, url = "https://www.reddit.com/r/IndianDankMemes/comments/abc/x/") => `<entry><title>${title}</title><link href="${url}" /><published>2026-10-18T00:00:00+00:00</published></entry>`;
const feed = (...entries: string[]) => `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">${entries.join("")}</feed>`;
const ok = (xml: string) => new Response(xml, { status: 200 });
const sighting = (title: string, rank = 1, source = "r/IndianDankMemes"): MemeSighting => ({ title, url: `https://www.reddit.com/r/x/comments/${rank}/`, source, rank });
const byId = (id: string) => MEME_FORMATS.find((m) => m.id === id)!;

describe("meme catalogue", () => {
  it("has unique ids, both languages, short captions and keywords that find each format", () => {
    assert.equal(new Set(MEME_FORMATS.map((m) => m.id)).size, MEME_FORMATS.length);
    for (const m of MEME_FORMATS) {
      assert.ok(m.name && m.origin, m.id);
      assert.ok(m.keywords.length > 0, `${m.id} needs keywords`);
      assert.ok(m.keywords.every((k) => k === k.toLowerCase()), `${m.id} keywords are lowercase`);
      for (const lang of ["en", "hi"] as MemeLanguage[]) {
        assert.ok(m.captions[lang].length >= 2, `${m.id} has two ${lang} captions`);
        for (const c of m.captions[lang]) assert.ok([...c.replaceAll("{item}", "x".repeat(MEME_ITEM_MAX))].length <= MEME_CAPTION_MAX, `${m.id} caption fits a card blank with a ${MEME_ITEM_MAX}-character item: ${c}`);
      }
    }
  });

  it("covers every industry with at least three formats", () => {
    const industries = ["healthcare-dental", "healthcare-clinic", "healthcare-skin", "healthcare-physician", "healthcare-physio", "healthcare-homeopathy", "healthcare-ayurveda", "fitness", "beauty", "real-estate", "education", "restaurant", "personal-brand", "ecommerce", "finance"] as const;
    for (const industry of industries) {
      const n = MEME_FORMATS.filter((m) => m.industries === "any" || m.industries.includes(industry)).length;
      assert.ok(n >= 3, `${industry} has ${n}`);
    }
  });
});

describe("parseMemeFeed", () => {
  it("keeps the title, link and rank, decodes entities, and drops threads, junk and foreign links", () => {
    const xml = feed(
      entry("Baburao &amp; the &quot;shop&quot;"),
      entry("Weekly megathread: what are you watching"),
      entry("No link here", ""),
      entry("Hosted elsewhere", "https://evil.example/post"),
      entry("Second real post", "https://www.reddit.com/r/IndianDankMemes/comments/def/y/"),
      "<entry><title></title></entry>",
    );
    const posts = parseMemeFeed(xml, "IndianDankMemes");
    assert.deepEqual(
      posts.map((p) => [p.title, p.rank, p.source]),
      [
        ['Baburao & the "shop"', 1, "r/IndianDankMemes"],
        ["Second real post", 2, "r/IndianDankMemes"],
      ],
    );
  });

  it("returns nothing for garbage instead of throwing", () => {
    assert.deepEqual(parseMemeFeed("not xml at all", "x"), []);
    assert.deepEqual(parseMemeFeed("", "x"), []);
  });

  it("stores no picture or body: only the fields of a sighting", () => {
    const [p] = parseMemeFeed(feed(entry("Hello")), "indiameme");
    assert.deepEqual(Object.keys(p).sort(), ["rank", "source", "title", "url"]);
  });
});

describe("fetchMemeTrending", () => {
  it("reads each community's weekly top feed, spaced out, and merges the posts", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => {
      urls.push(url);
      return ok(feed(entry(`post from ${url.split("/r/")[1].split("/")[0]}`, `${url.split("/top")[0]}/comments/1/a/`)));
    }) as unknown as typeof fetch;
    const out = await fetchMemeTrending({ fetchImpl, spacingMs: 0, now: new Date("2026-10-19T00:00:00Z") });
    assert.equal(urls.length, MEME_SUBREDDITS.length);
    assert.ok(urls.every((u) => u.includes("/top.rss?t=week")));
    assert.equal(out.sightings.length, MEME_SUBREDDITS.length);
    assert.equal(out.live, true);
    assert.equal(out.fetchedAt, "2026-10-19T00:00:00.000Z");
  });

  it("keeps what it has when a later request is throttled, and stops asking", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return calls === 1 ? ok(feed(entry("only one"))) : new Response("slow down", { status: 429 });
    }) as unknown as typeof fetch;
    const out = await fetchMemeTrending({ fetchImpl, spacingMs: 0 });
    assert.equal(out.sightings.length, 1);
    assert.equal(calls, 2, "no third request after a 429");
  });

  it("skips a dead community and throws only when nothing at all came back", async () => {
    const partial = (async (url: string) => (url.includes("indiameme/") ? ok(feed(entry("alive"))) : new Response("", { status: 404 }))) as unknown as typeof fetch;
    assert.equal((await fetchMemeTrending({ fetchImpl: partial, spacingMs: 0 })).sightings.length, 1);
    const dead = (async () => new Response("", { status: 403 })) as unknown as typeof fetch;
    await assert.rejects(fetchMemeTrending({ fetchImpl: dead, spacingMs: 0 }));
    const throttled = (async () => new Response("", { status: 429 })) as unknown as typeof fetch;
    await assert.rejects(fetchMemeTrending({ fetchImpl: throttled, spacingMs: 0 }));
  });
});

describe("getMemeTrending (cache)", () => {
  afterEach(() => {
    resetMemeTrendingCache();
    delete process.env.EDITOR_MEMES_SCRAPE_DISABLED;
  });
  const counting = (responder: () => Response | Promise<Response>) => {
    const state = { calls: 0 };
    const fetchImpl = (async () => {
      state.calls++;
      return responder();
    }) as unknown as typeof fetch;
    return { state, fetchImpl };
  };

  it("fetches once, serves the cache for three hours, then refreshes", async () => {
    resetMemeTrendingCache();
    const { state, fetchImpl } = counting(() => ok(feed(entry("hot"))));
    const opts = { fetchImpl, spacingMs: 0, subreddits: ["a"] };
    const first = await getMemeTrending({ ...opts, nowMs: 1_000 });
    await getMemeTrending({ ...opts, nowMs: 1_000 + CACHE_TTL_MS - 1 });
    assert.equal(state.calls, 1);
    assert.equal(first.live, true);
    await getMemeTrending({ ...opts, nowMs: 1_000 + CACHE_TTL_MS + 1 });
    assert.equal(state.calls, 2);
  });

  it("shares one request between concurrent callers", async () => {
    resetMemeTrendingCache();
    const { state, fetchImpl } = counting(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return ok(feed(entry("hot")));
    });
    const opts = { fetchImpl, spacingMs: 0, subreddits: ["a"], nowMs: 5 };
    await Promise.all([getMemeTrending(opts), getMemeTrending(opts), getMemeTrending(opts)]);
    assert.equal(state.calls, 1);
  });

  it("never throws: an outage gives an empty, not-live result and is not retried for ten minutes", async () => {
    resetMemeTrendingCache();
    const { state, fetchImpl } = counting(() => new Response("", { status: 429 }));
    const opts = { fetchImpl, spacingMs: 0, subreddits: ["a"] };
    const out = await getMemeTrending({ ...opts, nowMs: 100 });
    assert.deepEqual([out.live, out.sightings.length], [false, 0]);
    await getMemeTrending({ ...opts, nowMs: 100 + FAILURE_BACKOFF_MS - 1 });
    assert.equal(state.calls, 1, "backing off");
    await getMemeTrending({ ...opts, nowMs: 100 + FAILURE_BACKOFF_MS + 1 });
    assert.equal(state.calls, 2);
  });

  it("serves the last good result when a refresh fails", async () => {
    resetMemeTrendingCache();
    let healthy = true;
    const { fetchImpl } = counting(() => (healthy ? ok(feed(entry("kept"))) : new Response("", { status: 500 })));
    const opts = { fetchImpl, spacingMs: 0, subreddits: ["a"] };
    await getMemeTrending({ ...opts, nowMs: 0 });
    healthy = false;
    const later = await getMemeTrending({ ...opts, nowMs: CACHE_TTL_MS + 10 });
    assert.deepEqual(later.sightings.map((s) => s.title), ["kept"]);
  });

  it("makes no request at all when switched off", async () => {
    resetMemeTrendingCache();
    process.env.EDITOR_MEMES_SCRAPE_DISABLED = "true";
    const { state, fetchImpl } = counting(() => ok(feed(entry("x"))));
    const out = await getMemeTrending({ fetchImpl, spacingMs: 0 });
    assert.equal(state.calls, 0);
    assert.equal(out.live, false);
  });
});

describe("meme title safety", () => {
  it("drops political, abusive and tragic titles before they are kept or shown", () => {
    for (const bad of ["Sanghi meloni?", "Average feminist larp", "🇮🇳❤️🇵🇰🖕", "bhai ye bsdk kaun hai", "Modi ji at the rally", "Man dies in accident", "Reservation debate be like"]) assert.equal(memeTitleSafe(bad), false, bad);
    for (const fine of ["Active Kumar", "Hera Pheri Baburao when the bill comes", "Jethalal and the sale", "Chai break at office"]) assert.equal(memeTitleSafe(fine), true, fine);
    const xml = feed(entry("Sanghi meloni?"), entry("Baburao at the shop"));
    assert.deepEqual(parseMemeFeed(xml, "x").map((p) => p.title), ["Baburao at the shop"]);
  });
});

describe("hasPhrase", () => {
  it("matches whole words and phrases only", () => {
    assert.equal(hasPhrase("big sale today", "sale"), true);
    assert.equal(hasPhrase("wholesale", "sale"), false);
    assert.equal(hasPhrase("Average feminist larp", "emi"), false);
    assert.equal(hasPhrase("emi offers", "emi"), true);
    assert.equal(hasPhrase("Hera Pheri!", "hera pheri"), true);
    assert.equal(hasPhrase("a.b", "a.b"), true, "regex characters in a phrase are literal");
    assert.equal(hasPhrase("axb", "a.b"), false);
  });

  it("does not let a stray substring in a hot title boost a format", () => {
    const monday = byId("monday-mood");
    assert.deepEqual(sightingsFor(monday, [sighting("Average feminist larp")]), []);
  });
});

describe("getMemeTrending across communities", () => {
  afterEach(() => resetMemeTrendingCache());

  it("fills in one community per visit when Reddit throttles, and keeps the earlier ones", async () => {
    resetMemeTrendingCache();
    const asked: string[] = [];
    let throttleAfter = 1;
    const fetchImpl = (async (url: string) => {
      const sub = url.split("/r/")[1].split("/")[0];
      asked.push(sub);
      if (asked.length > throttleAfter) {
        throttleAfter = 0;
        return new Response("", { status: 429 });
      }
      return ok(feed(entry(`post of ${sub}`, `https://www.reddit.com/r/${sub}/comments/1/a/`)));
    }) as unknown as typeof fetch;
    const subreddits = ["a", "b", "c"];
    const opts = { fetchImpl, spacingMs: 0, subreddits };

    const v1 = await getMemeTrending({ ...opts, nowMs: 1_000 });
    assert.deepEqual(asked, ["a", "b"], "a was read, b was throttled");
    assert.deepEqual(v1.sightings.map((s) => s.source), ["r/a"]);

    await getMemeTrending({ ...opts, nowMs: 1_000 + FAILURE_BACKOFF_MS - 1 });
    assert.equal(asked.length, 2, "backing off after the 429");

    throttleAfter = 1; // one more request is allowed this visit
    asked.length = 0;
    const v2 = await getMemeTrending({ ...opts, nowMs: 1_000 + FAILURE_BACKOFF_MS + 1 });
    assert.equal(asked[0], "b", "carries on with the community not yet read, not a again");
    assert.deepEqual(v2.sightings.map((s) => s.source).sort(), ["r/a", "r/b"]);
  });

  it("does not retry a dead community until the cache time passes", async () => {
    resetMemeTrendingCache();
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      asked.push(url.split("/r/")[1].split("/")[0]);
      return url.includes("/r/dead/") ? new Response("", { status: 404 }) : ok(feed(entry("alive")));
    }) as unknown as typeof fetch;
    const opts = { fetchImpl, spacingMs: 0, subreddits: ["dead", "ok"] };
    await getMemeTrending({ ...opts, nowMs: 10 });
    await getMemeTrending({ ...opts, nowMs: 20 });
    assert.deepEqual(asked, ["dead", "ok"]);
  });
});

describe("recommendMemes", () => {
  const restaurant = { industry: "restaurant" as const, name: "Sharma Sweets", language: "en" as const };
  const none = { description: "", tags: [], item: "" };

  it("puts formats made for the industry above generic ones, and leaves out formats for other industries", () => {
    const recs = recommendMemes(restaurant, none, []);
    const ids = recs.map((r) => r.formatId);
    assert.equal(ids[0], "rasode-mein-kaun-tha");
    assert.ok(!ids.includes("jaadu-ki-jhappi"), "a doctor format is not offered to a sweet shop");
    assert.ok(recs.length <= 8);
    assert.ok(recs.every((r) => r.captions.length > 0));
  });

  it("lifts a format that is hot this week, with the post as evidence", () => {
    const quiet = recommendMemes(restaurant, none, []);
    const rank = (recs: typeof quiet, id: string) => recs.findIndex((r) => r.formatId === id);
    const hot = recommendMemes(restaurant, none, [sighting("Sholay Gabbar reaction when the queue is long", 1), sighting("kitne aadmi the, again", 3)]);
    assert.ok(rank(hot, "kitne-aadmi-the") < rank(quiet, "kitne-aadmi-the"), "moved up");
    const sholay = hot.find((r) => r.formatId === "kitne-aadmi-the")!;
    assert.equal(sholay.sightings.length, 2);
    assert.ok(sholay.reasons.some((r) => r.kind === "trending" && r.count === 2));
    assert.ok(sholay.score > quiet.find((r) => r.formatId === "kitne-aadmi-the")!.score);
  });

  it("caps the heat so a flood of posts cannot beat a format that suits the business", () => {
    const flood = Array.from({ length: 40 }, (_, i) => sighting(`Baburao meme ${i}`, (i % 25) + 1));
    const recs = recommendMemes(restaurant, none, flood);
    assert.equal(recs[0].formatId, "rasode-mein-kaun-tha");
  });

  it("uses the owner's own words: a description mentioning price brings in a finance format for a shop", () => {
    const base = recommendMemes({ ...restaurant, industry: "ecommerce" }, none, []);
    const withWords = recommendMemes({ ...restaurant, industry: "ecommerce" }, { ...none, description: "Big discount and a new price on loan offers", tags: ["sale"] }, []);
    const score = (recs: typeof base, id: string) => recs.find((r) => r.formatId === id)?.score ?? 0;
    assert.ok(score(withWords, "double-paisa") > score(base, "double-paisa"));
    const words = withWords.find((r) => r.formatId === "double-paisa")!.reasons.find((r) => r.kind === "words");
    assert.ok(words && words.kind === "words" && words.words.length > 0);
  });

  it("gives the same answer for the same input", () => {
    const a = recommendMemes(restaurant, none, [sighting("Jethalal at the shop")]);
    const b = recommendMemes(restaurant, none, [sighting("Jethalal at the shop")]);
    assert.deepEqual(a, b);
  });

  it("writes captions in the business's language", () => {
    const hi = recommendMemes({ ...restaurant, language: "hi" }, { ...none, item: "केसर जलेबी" }, []);
    assert.ok(hi[0].captions.some((c) => /[ऀ-ॿ]/.test(c) && c.includes("केसर जलेबी")));
  });
});

describe("captions", () => {
  const fmt = byId("baburao-style");

  it("fills the blank with what the owner typed, and puts those captions first", () => {
    const out = fillCaptions(fmt, "en", "Kesar jalebi", "Sharma Sweets");
    assert.equal(out[0], "Ye Kesar jalebi ka style hai, Baburao!");
    assert.equal(out.length, 2);
  });

  it("with nothing typed, offers the captions that need no blank first and uses the business name for the rest", () => {
    const out = fillCaptions(fmt, "en", "  ", "Sharma Sweets");
    assert.equal(out[0], "Other shops: full price. Us: Baburao style");
    assert.equal(out[1], "Ye Sharma Sweets ka style hai, Baburao!");
  });

  it("never invents a product: with no item and no name it uses a neutral word", () => {
    assert.ok(fillCaptions(fmt, "en", "", "")[1].includes("this"));
    assert.ok(fillCaptions(fmt, "hi", "", "")[1].includes("ये"));
  });

  it("cuts a long blank to the item limit so every caption still fits a card, and drops one that cannot", () => {
    const out = fillCaptions(fmt, "en", "x".repeat(60), "n");
    assert.ok(out.length > 0 && out.every((c) => [...c].length <= MEME_CAPTION_MAX));
    assert.ok(out[0].includes("x".repeat(MEME_ITEM_MAX)) && !out[0].includes("x".repeat(MEME_ITEM_MAX + 1)));
    const huge = { ...fmt, captions: { en: ["y".repeat(100) + " {item}"], hi: [] } };
    assert.deepEqual(fillCaptions(huge, "en", "z", "n"), []);
  });

  it("matches hot posts to a format by its keywords, case-insensitively", () => {
    assert.equal(sightingsFor(fmt, [sighting("HERA PHERI vibes"), sighting("cricket")]).length, 1);
  });

  it("lists the week's top posts once each, best rank first", () => {
    const top = topSightings([sighting("B", 3), sighting("A", 1), sighting("a", 2, "r/indiameme"), sighting("C", 4)], 3);
    assert.deepEqual(top.map((s) => s.title), ["A", "B", "C"]);
  });
});

describe("suggestions on the editor's meme card", () => {
  const business = { name: "Sharma Sweets", handle: "sharmasweets", place: "Delhi" };
  const plan = () => editPlanSchema.parse({ version: 1, sources: [{ id: "v1", assetId: "a1", kind: "video", durationSec: 12 }], segments: [{ id: "s1", sourceId: "v1", startSec: 0, endSec: 12 }] });

  it("every caption in the catalogue becomes a valid meme in both languages", () => {
    for (const m of MEME_FORMATS) {
      for (const language of ["en", "hi"] as const) {
        for (const caption of fillCaptions(m, language, "x".repeat(MEME_ITEM_MAX), "Sharma Sweets")) {
          const added = insertMeme(plan(), { templateId: "caption-bar", fields: { caption } }, { kind: "split", segmentId: "s1", atSec: 4 });
          assert.ok(added.ok, `${m.id} ${language}: ${caption}`);
          assert.ok(editPlanSchema.safeParse(added.plan).success, `${m.id} ${language} keeps the plan valid`);
          assert.deepEqual(composeMeme("caption-bar", { caption }, { ...business, language })?.layout, "caption-bar");
        }
      }
    }
  });

  it("a suggestion is the caption of a caption-bar card, with the business name as the tag", () => {
    const card = composeMeme("caption-bar", { caption: "Ye jalebi ka style hai, Baburao!" }, { ...business, language: "en" });
    assert.deepEqual(card, { layout: "caption-bar", caption: "Ye jalebi ka style hai, Baburao!", tag: "Sharma Sweets" });
  });

  it("an empty caption does not make a meme", () => {
    assert.equal(composeMeme("caption-bar", { caption: "  " }, { ...business, language: "en" }), null);
    assert.deepEqual(insertMeme(plan(), { templateId: "caption-bar", fields: { caption: "" } }, { kind: "gap", index: 1 }), { ok: false, reason: "blanks" });
  });

  it("two suggestions fit; a third is refused like any other meme", () => {
    let p = plan();
    for (const index of [1, 0]) {
      const r = insertMeme(p, { templateId: "caption-bar", fields: { caption: "Chai ready" } }, { kind: "gap", index });
      assert.ok(r.ok);
      p = r.plan;
    }
    assert.deepEqual(insertMeme(p, { templateId: "caption-bar", fields: { caption: "Chai ready" } }, { kind: "gap", index: 1 }), { ok: false, reason: "full" });
  });
});
