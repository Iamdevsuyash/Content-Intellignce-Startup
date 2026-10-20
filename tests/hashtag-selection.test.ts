/** Hashtag scoring and the 5-tag Instagram selection, run on the saved real scrapes (fetched 2026-10-20). No network. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { businessTag, INSTAGRAM_HASHTAG_LIMIT, planPostHashtags, scoreHashtags, selectHashtags } from "../src/lib/hashtags";
import { parseBestHashtags, parseTrends24 } from "../src/lib/hashtags/sources";
import type { WorkspaceContext } from "../src/lib/ai/context";
import type { Workspace } from "../src/lib/types";

const fixture = (name: string) => readFileSync(path.join(import.meta.dirname, "fixtures", name), "utf8");
const scraped = [...parseBestHashtags(fixture("best-hashtags-dentist.html"), "dentist"), ...parseTrends24(fixture("trends24-india.html"))];

const base = {
  businessName: "Smile Dental Care",
  postText: "Dussehra smile makeover offer: free teeth whitening with every check-up. Book your visit.",
  industryWords: ["dental", "dentist", "teeth", "oral health"],
  city: "Lucknow",
  candidates: scraped,
};

describe("businessTag", () => {
  it("makes one word from the name, or none when it is unusable", () => {
    assert.equal(businessTag("Smile Dental Care"), "smiledentalcare");
    assert.equal(businessTag("Dr. Mehta's Clinic"), "drmehtasclinic");
    assert.equal(businessTag("!"), null);
  });
});

describe("selectHashtags", () => {
  const sel = selectHashtags(base);

  it("returns five tags with the business name first", () => {
    assert.equal(sel.tags.length, INSTAGRAM_HASHTAG_LIMIT);
    assert.equal(sel.tags[0], "smiledentalcare");
    assert.equal(new Set(sel.tags).size, 5);
  });

  it("drops trending tags that have nothing to do with the post", () => {
    const all = sel.scored.map((s) => s.tag);
    assert.ok(!all.some((t) => t.startsWith("galaxy") || t === "besttimetobuynow"), "phone-sale hashtags are off-topic for a dentist");
  });

  it("uses a trending tag when it fits the post (Dussehra offer)", () => {
    assert.ok(sel.scored.find((s) => s.tag === "happydussehra")?.why.includes("trending now"));
  });

  it("favours reachable niche tags over giants, with at most one giant", () => {
    const giants = sel.tags.slice(1).filter((t) => (sel.scored.find((s) => s.tag === t)?.reach ?? 1) <= 0.45);
    assert.ok(giants.length <= 1);
    const byTag = new Map(scoreHashtags(base).map((s) => [s.tag, s]));
    const niche = byTag.get("orthodontist")?.score ?? 0;
    const crowded = byTag.get("covid")?.score ?? 0;
    assert.ok(niche > crowded, "#orthodontist (niche) outranks #covid (giant, barely related)");
  });

  it("reserves a slot for a local tag, even when others score higher", () => {
    const local = { tag: "lucknowdental", source: "post" as const, tier: "unknown" as const, rank: 0 };
    const withLocal = selectHashtags({ ...base, candidates: [...scraped, local] });
    assert.equal(withLocal.tags[1], "lucknowdental");
    assert.equal(withLocal.tags.length, 5);
  });

  it("skips near-duplicates of the business tag and of each other", () => {
    const rest = sel.tags.slice(1);
    assert.ok(!(rest.includes("dentist") && rest.includes("dentistry")), "no both #dentist and #dentistry");
  });

  it("scores a local tag above the same tag without the city", () => {
    const local = { tag: "lucknowdentist", source: "post" as const, tier: "unknown" as const, rank: 0 };
    const plain = { tag: "dentists", source: "post" as const, tier: "unknown" as const, rank: 0 };
    const [a, b] = ["lucknowdentist", "dentists"].map((t) => scoreHashtags({ ...base, candidates: [t === "lucknowdentist" ? local : plain] })[0]);
    assert.ok(a.score > b.score);
    assert.ok(a.why.includes("local"));
  });

  it("puts a trend's own hashtags in even with no overlap, and honours solemn occasions", () => {
    const trending = { tag: "shraddh", source: "trends24" as const, tier: "trending" as const, rank: 0 };
    const input = { ...base, postText: "Free check-up camp", candidates: [trending] };
    assert.equal(scoreHashtags(input).length, 0, "unrelated trending tag is gated out");
    assert.equal(scoreHashtags({ ...input, trendTags: ["shraddh"] }).length, 1, "but the idea's own tag is kept");
    assert.equal(scoreHashtags({ ...input, trendTags: [], solemn: true, postText: "shraddh" }).length, 0, "solemn: no riding trending tags");
  });

  it("still returns the business tag alone when nothing else is relevant", () => {
    assert.deepEqual(selectHashtags({ ...base, candidates: [] }).tags, ["smiledentalcare"]);
  });

  it("is deterministic", () => {
    assert.deepEqual(selectHashtags(base).tags, selectHashtags({ ...base, candidates: [...scraped].reverse() }).tags);
  });
});

describe("planPostHashtags", () => {
  const workspace = { name: "Smile Dental Care", industry: "healthcare-dental", location: "Lucknow, Uttar Pradesh", brand: { services: ["teeth whitening", "braces"] } } as unknown as Workspace;
  const ctx = { workspace } as unknown as WorkspaceContext;
  const script = {
    headline: "Whiten your smile this Dussehra",
    cta: "Book your visit",
    caption: "Free teeth whitening with every check-up.",
    hashtags: ["teethwhitening", "dentist", "lucknow", "smile", "dental", "clinic", "oralhealth", "braces"],
  };
  const input = { topic: "Teeth whitening offer", notes: "Free with every check-up until Dussehra", platform: "instagram" as const };

  it("caps Instagram at five with the business tag first, offline", async () => {
    const tags = await planPostHashtags({ ctx, input, script, offline: true });
    assert.equal(tags.length, 5);
    assert.equal(tags[0], "smiledentalcare");
    assert.ok(tags.includes("teethwhitening"), "the offer's own tag survives");
  });

  it("scrapes when online, and falls back quietly when the scrapers are down", async () => {
    const page = (url: string) => (url.includes("best-hashtags") ? fixture("best-hashtags-dentist.html") : fixture("trends24-india.html"));
    const up = (async (url: string) => new Response(page(url))) as unknown as typeof fetch;
    const down = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    const online = await planPostHashtags({ ctx, input, script, fetch: up });
    const offline = await planPostHashtags({ ctx, input, script, fetch: down });
    assert.equal(online.length, 5);
    assert.equal(offline.length, 5);
    assert.ok(online.some((t) => !script.hashtags.includes(t) && t !== "smiledentalcare"), "a scraped tag made it in");
  });

  it("leaves other platforms alone", async () => {
    assert.deepEqual(await planPostHashtags({ ctx, input: { ...input, platform: "facebook" }, script, offline: true }), script.hashtags);
  });
});
