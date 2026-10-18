import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { buildPins, parseCsv } from "../scripts/import-pincodes";
import { fetchWithFallback } from "../src/lib/trend-intel/geo";
import { clearTrendCache } from "../src/lib/trend-intel/http";
import { buildSourceTargets, hierarchicalGeoKeys, locationFromWorkspaceLocation, parseLocation, resolvePincode, resolveWorkspaceGeo, withTargets } from "../src/lib/trend-intel/location";
import { defaultLanguages, isPincode, lookupPincode, stateFromPin } from "../src/lib/trend-intel/pincode";
import { googleNewsSource, googleSuggestSource, googleTrendsSource } from "../src/lib/trend-intel/sources/google";
import { getTrendStore, resetTrendStore } from "../src/lib/trend-intel/store";
import type { TrendQuery } from "../src/lib/trend-intel/types";
import { buildTrendQuery, placeAliases } from "../src/lib/trend-intel/vocabulary";
import { buildWorkspaceLocation, canonicalCity, locationFromFreeText } from "../src/lib/trend-intel/workspace-location";
import { DEFAULT_BRAND, DEFAULT_DETAILS, type Workspace } from "../src/lib/types";

// Never touch a real database from tests, even when .env sets DATABASE_URL.
process.env.SITARE_FORCE_STATIC = "true";

const workspace: Workspace = {
  id: "ws_loc",
  name: "Kothrud Dental",
  industry: "healthcare-dental",
  location: "Pune, Maharashtra",
  description: "",
  handle: "@x",
  followers: 0,
  platforms: ["instagram"],
  timezone: "Asia/Kolkata",
  plan: "growth",
  brand: { ...DEFAULT_BRAND, services: ["braces"] },
  details: structuredClone(DEFAULT_DETAILS),
};

describe("PIN codes", () => {
  it("validates the shape", () => {
    assert.ok(isPincode("411038"));
    for (const bad of ["012345", "41103", "4110388", "abcdef", ""]) assert.equal(isPincode(bad), false, bad);
  });
  it("knows the state of a PIN from its range", () => {
    const expected: Record<string, string> = { "411038": "IN-MH", "700001": "IN-WB", "560001": "IN-KA", "110001": "IN-DL", "682001": "IN-KL", "600001": "IN-TN", "800001": "IN-BR", "834001": "IN-JH", "248001": "IN-UT", "403001": "IN-GA", "380001": "IN-GJ", "500001": "IN-TG", "226001": "IN-UP", "781001": "IN-AS" };
    for (const [pin, state] of Object.entries(expected)) assert.equal(stateFromPin(pin), state, pin);
    assert.equal(stateFromPin("999999"), null);
  });
  it("uses the prefix table for a city and the exact table when it has the PIN", () => {
    const pune = lookupPincode("411038");
    assert.equal(pune?.city, "Pune");
    assert.equal(pune?.stateCode, "IN-MH");
    assert.equal(pune?.precision, "prefix");
    assert.equal(pune?.stateName, "Maharashtra");
    const noida = lookupPincode("201301");
    assert.equal(noida?.city, "Noida");
    assert.equal(noida?.precision, "pin");
  });
  it("falls back to the state when only the range is known", () => {
    const r = lookupPincode("844101");
    assert.equal(r?.stateCode, "IN-BR");
    assert.equal(r?.precision, "state");
    assert.equal(r?.city, undefined);
  });
  it("returns null for an invalid PIN", () => {
    assert.equal(lookupPincode("12"), null);
  });
  it("maps states to default customer languages", () => {
    assert.deepEqual(defaultLanguages("IN-MH"), ["mr", "hi", "en"]);
    assert.deepEqual(defaultLanguages("IN-WB"), ["bn", "en", "hi"]);
    assert.deepEqual(defaultLanguages("IN-TN"), ["ta", "en"]);
    assert.deepEqual(defaultLanguages("IN-KL"), ["ml", "en"]);
    assert.deepEqual(defaultLanguages("IN-KA"), ["kn", "en"]);
    assert.deepEqual(defaultLanguages("IN-GJ"), ["gu", "hi", "en"]);
    assert.deepEqual(defaultLanguages("IN-UP"), ["hi", "en"]);
    assert.deepEqual(defaultLanguages("IN-BR"), ["hi", "en"]);
    assert.deepEqual(defaultLanguages("IN-RJ"), ["hi", "en"]);
    assert.deepEqual(defaultLanguages(undefined), ["hi", "en"]);
  });
});

describe("hierarchy and per-source targets", () => {
  const pune = withTargets({ ...parseLocation("Pune, Maharashtra"), locality: "Kothrud", pincode: "411038", languages: ["mr", "hi", "en"], latitude: 18.5, longitude: 73.8 });

  it("builds hierarchical geo keys", () => {
    assert.deepEqual(hierarchicalGeoKeys(pune), ["IN", "IN-MH", "IN-MH:pune", "IN-MH:pune:411038"]);
    assert.deepEqual(hierarchicalGeoKeys(parseLocation("Pune, Maharashtra")), ["IN", "IN-MH", "IN-MH:pune"]);
    assert.deepEqual(pune.geoKeys, ["IN", "IN-MH", "IN-MH:pune", "IN-MH:pune:411038"]);
  });
  it("aims Google News at English, the regional edition and the locality", () => {
    const [en, mr, loc] = pune.targets!.googleNews;
    assert.deepEqual([en.hl, en.ceid, en.lang], ["en-IN", "IN:en", "en"]);
    assert.deepEqual([mr.hl, mr.ceid, mr.lang], ["mr", "IN:mr", "mr"]);
    assert.match(mr.query, /पुणे/);
    assert.match(loc.query, /Kothrud/);
  });
  it("tries the state feed then the country", () => {
    assert.deepEqual(pune.targets!.trendsRss, [{ geo: "IN-MH", level: "state" }, { geo: "IN", level: "country" }]);
    assert.deepEqual(buildSourceTargets(parseLocation("Atlantis, Narnia")).trendsRss.map((t) => t.geo), ["IN"]);
  });
  it("aims suggest at the locality in the customers' language, with native spellings", () => {
    assert.equal(pune.targets!.suggest.place, "kothrud");
    assert.equal(pune.targets!.suggest.hl, "mr");
    assert.equal(pune.targets!.suggest.gl, "in");
    assert.ok(pune.targets!.suggest.extraPlaces.includes("पुणे"));
  });
  it("points weather at the coordinates, reddit at the city sub and X at an unverified WOEID", () => {
    assert.deepEqual(pune.targets!.weather, { latitude: 18.5, longitude: 73.8 });
    assert.deepEqual(pune.targets!.reddit, ["pune"]);
    assert.deepEqual(pune.targets!.xWoeid, { id: 2295412, verified: false });
    assert.equal(withTargets(parseLocation("Kochi, Kerala")).targets!.weather, null);
  });
  it("Kolkata gets a Bengali edition in Bengali script", () => {
    const k = withTargets(parseLocation("Kolkata, West Bengal"));
    assert.equal(k.targets!.googleNews[1].lang, "bn");
    assert.match(k.targets!.googleNews[1].query, /কলকাতা/);
  });
  it("adds aliases and native script to the query", () => {
    const aliases = placeAliases(withTargets(parseLocation("Varanasi, Uttar Pradesh")));
    for (const a of ["Varanasi", "Banaras", "Kashi", "वाराणसी"]) assert.ok(aliases.includes(a), a);
    const q = buildTrendQuery(workspace, pune);
    assert.deepEqual(q.languages, ["mr", "hi", "en"]);
    assert.ok(q.placeAliases?.includes("Kothrud") && q.placeAliases.includes("पुणे"));
  });
});

describe("fetchWithFallback", () => {
  const levels = [
    { level: "state", key: "IN-MH" },
    { level: "country", key: "IN" },
  ];
  it("stops at the first level with enough items", async () => {
    const calls: string[] = [];
    const r = await fetchWithFallback(levels, async (l) => (calls.push(l.key), [1, 2, 3]));
    assert.equal(r.levelUsed, "state");
    assert.deepEqual(calls, ["IN-MH"]);
  });
  it("falls back when a level is empty or throws, and records why", async () => {
    const r = await fetchWithFallback(levels, async (l) => (l.level === "state" ? [] : [1, 2, 3, 4]));
    assert.equal(r.levelUsed, "country");
    assert.deepEqual(r.tried.map((t) => [t.key, t.count]), [["IN-MH", 0], ["IN", 4]]);
    const r2 = await fetchWithFallback(levels, async (l) => {
      if (l.level === "state") throw new Error("429");
      return [1, 2, 3];
    });
    assert.equal(r2.levelUsed, "country");
    assert.equal(r2.tried[0].error, "429");
  });
  it("returns the best partial answer when no level reaches the minimum", async () => {
    const r = await fetchWithFallback(levels, async (l) => (l.level === "state" ? [1] : [1, 2]), 5);
    assert.equal(r.levelUsed, "country");
    assert.deepEqual(r.items, [1, 2]);
  });
  it("reports null when everything is empty", async () => {
    const r = await fetchWithFallback(levels, async () => []);
    assert.equal(r.levelUsed, null);
    assert.deepEqual(r.items, []);
  });
});

describe("workspace location model", () => {
  it("builds a location from a PIN, with default languages and the metro cluster", () => {
    const l = buildWorkspaceLocation({ pincode: "411038", locality: "Kothrud", confirm: true, now: Date.parse("2026-10-18T00:00:00Z") })!;
    assert.deepEqual([l.stateCode, l.stateName, l.city, l.cityCanonical, l.geoSource], ["IN-MH", "Maharashtra", "Pune", "Pune", "pincode"]);
    assert.deepEqual(l.customerLanguages, ["mr", "hi", "en"]);
    assert.equal(l.serviceRadiusKm, 10);
    assert.equal(l.metroCluster, "pune-pcmc");
    assert.equal(l.xWoeid, 2295412);
    assert.equal(l.confirmedAt, "2026-10-18T00:00:00.000Z");
    assert.equal(buildWorkspaceLocation({ pincode: "201301" })?.metroCluster, "delhi-ncr");
  });
  it("respects the owner's edits and rejects bad ones", () => {
    const l = buildWorkspaceLocation({ pincode: "411038", city: "Baner", languages: ["en", "hi", "xx1"], serviceRadiusKm: 25 })!;
    assert.equal(l.city, "Baner");
    assert.deepEqual(l.customerLanguages, ["en", "hi"]);
    assert.equal(l.serviceRadiusKm, 25);
    assert.equal(l.confirmedAt, null);
    assert.equal(buildWorkspaceLocation({ pincode: "411038", serviceRadiusKm: 7 })!.serviceRadiusKm, 10);
  });
  it("needs a city and a state", () => {
    assert.equal(buildWorkspaceLocation({}), null);
    assert.equal(buildWorkspaceLocation({ city: "Pune" }), null);
    assert.ok(buildWorkspaceLocation({ city: "Pune", stateCode: "IN-MH" }));
  });
  it("canonicalises old city names", () => {
    assert.equal(canonicalCity("Bangalore"), "Bengaluru");
    assert.equal(canonicalCity("gurgaon"), "Gurugram");
    assert.equal(canonicalCity("banaras"), "Varanasi");
    assert.equal(canonicalCity("pune"), "Pune");
  });
  it("backfills an unconfirmed location from the free text", () => {
    const l = locationFromFreeText("Varanasi, Uttar Pradesh")!;
    assert.deepEqual([l.stateCode, l.cityCanonical, l.geoSource, l.confirmedAt], ["IN-UP", "Varanasi", "backfill", null]);
    assert.deepEqual(l.customerLanguages, ["hi", "en"]);
    assert.equal(locationFromFreeText("Atlantis"), null);
    assert.equal(locationFromFreeText("")?.city, undefined);
  });
  it("round-trips into a resolved location with targets", () => {
    const stored = { ...buildWorkspaceLocation({ pincode: "411038", locality: "Kothrud", confirm: true })!, id: "l", workspaceId: "w" };
    const r = locationFromWorkspaceLocation(stored);
    assert.deepEqual([r.city, r.region, r.regionCode, r.locality, r.pincode], ["Pune", "Maharashtra", "IN-MH", "Kothrud", "411038"]);
    assert.ok(r.targets && r.geoKeys?.includes("IN-MH:pune:411038"));
  });
});

describe("resolving with the network stubbed", () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    clearTrendCache();
    resetTrendStore();
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it("a stored location needs no geocoding when it has coordinates", async () => {
    let hits = 0;
    globalThis.fetch = (async () => (hits++, new Response("{}"))) as typeof fetch;
    const stored = { ...buildWorkspaceLocation({ pincode: "411038", confirm: true })!, id: "l", workspaceId: "w" };
    const r = await resolveWorkspaceGeo(workspace, stored);
    assert.equal(hits, 0);
    assert.equal(r.city, "Pune");
    assert.ok(r.latitude !== undefined && r.targets);
  });
  it("without a stored location it uses the free text and still gets targets and languages", async () => {
    globalThis.fetch = (async () => Response.json({ results: [{ name: "Pune", latitude: 18.5, longitude: 73.8, country_code: "IN", admin1: "Maharashtra" }] })) as typeof fetch;
    const r = await resolveWorkspaceGeo(workspace, null);
    assert.equal(r.regionCode, "IN-MH");
    assert.deepEqual(r.languages, ["mr", "hi", "en"]);
    assert.ok(r.targets?.googleNews.length);
  });
  it("PIN resolution works offline and adds locality names when the geocoder answers", async () => {
    globalThis.fetch = (async () => {
      throw new Error("offline");
    }) as typeof fetch;
    const off = await resolvePincode("411038");
    assert.equal(off.lookup?.city, "Pune");
    assert.deepEqual(off.localities, []);
    assert.deepEqual(off.languages, ["mr", "hi", "en"]);

    globalThis.fetch = (async () => Response.json({ results: [{ name: "Kothrud", latitude: 18.5, longitude: 73.8, country_code: "IN", admin1: "Maharashtra" }, { name: "Karve Nagar", latitude: 18.49, longitude: 73.81, country_code: "IN" }, { name: "Elsewhere", latitude: 1, longitude: 1, country_code: "US" }] })) as typeof fetch;
    clearTrendCache();
    const on = await resolvePincode("411038");
    assert.deepEqual(on.localities, ["Kothrud", "Karve Nagar"]);
    assert.equal((await resolvePincode("12")).lookup, null);
  });
  it("the primary location persists in the store", async () => {
    const store = await getTrendStore();
    assert.equal(await store.getPrimaryLocation("w1"), null);
    const saved = await store.upsertPrimaryLocation("w1", buildWorkspaceLocation({ pincode: "411038", confirm: true })!);
    assert.equal(saved.workspaceId, "w1");
    const again = await store.upsertPrimaryLocation("w1", buildWorkspaceLocation({ pincode: "700001", confirm: true })!);
    assert.equal(again.id, saved.id);
    assert.equal((await store.getPrimaryLocation("w1"))?.cityCanonical, "Kolkata");
  });
});

describe("Google sources use the targets", () => {
  const realFetch = globalThis.fetch;
  const realInfo = console.info;
  const rss = (titles: string[]) => `<rss>${titles.map((t) => `<item><title>${t}</title><ht:approx_traffic>1000+</ht:approx_traffic></item>`).join("")}</rss>`;
  beforeEach(() => {
    clearTrendCache();
    console.info = () => {};
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    console.info = realInfo;
  });
  const loc = withTargets({ ...parseLocation("Pune, Maharashtra"), locality: "Kothrud", languages: ["mr", "hi", "en"], latitude: 18.5, longitude: 73.8 });
  const q = (): TrendQuery => ({ location: loc, industry: "healthcare-dental", keywords: ["dentist", "braces"], seedHashtags: [], subreddits: [], limit: 10 });

  it("news fetches each edition and the locality query", async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (input: string | URL) => (urls.push(String(input)), new Response(`<rss><item><title>Camp ${urls.length} - Pub</title><source>Pub</source></item></rss>`))) as typeof fetch;
    const { signals, via } = await googleNewsSource.fetch(q());
    assert.equal(urls.length, 3);
    assert.ok(urls.some((u) => u.includes("hl=en-IN") && u.includes("ceid=IN%3Aen") === false && u.includes("ceid=IN:en")));
    assert.ok(urls.some((u) => u.includes("hl=mr") && u.includes("ceid=IN:mr")));
    assert.ok(urls.some((u) => decodeURIComponent(u).includes('"Kothrud" Pune')));
    assert.equal(via, "rss:en+mr+en");
    assert.deepEqual(new Set(signals.map((s) => s.lang)), new Set(["en", "mr"]));
  });
  it("trends use the state feed when it has enough items", async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (input: string | URL) => (urls.push(String(input)), new Response(rss(["a", "b", "c", "d"])))) as typeof fetch;
    const { via, signals } = await googleTrendsSource.fetch(q());
    assert.deepEqual(urls.map((u) => new URL(u).searchParams.get("geo")), ["IN-MH"]);
    assert.equal(via, "rss:IN-MH");
    assert.equal(signals[0].locality.level, "region");
  });
  it("trends fall back to the country when the state feed is empty, and log it", async () => {
    const logs: string[] = [];
    console.info = (m: string) => void logs.push(m);
    const urls: string[] = [];
    globalThis.fetch = (async (input: string | URL) => {
      urls.push(String(input));
      const geo = new URL(String(input)).searchParams.get("geo");
      return new Response(geo === "IN-MH" ? "<rss></rss>" : rss(["a", "b", "c"]));
    }) as typeof fetch;
    const { via, signals } = await googleTrendsSource.fetch(q());
    assert.deepEqual(urls.map((u) => new URL(u).searchParams.get("geo")), ["IN-MH", "IN"]);
    assert.equal(via, "rss:IN");
    assert.equal(signals[0].locality.level, "country");
    assert.match(logs.join("\n"), /IN-MH=0, IN=3 -> country/);
  });
  it("trends fail only when every level fails", async () => {
    globalThis.fetch = (async () => new Response("no", { status: 404 })) as typeof fetch;
    await assert.rejects(googleTrendsSource.fetch(q()));
  });
  it("suggest asks in the customers' language about the locality, plus native spellings", async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (input: string | URL) => (urls.push(String(input)), Response.json(["q", ["dentist kothrud cost"]]))) as typeof fetch;
    await googleSuggestSource.fetch(q());
    const params = urls.map((u) => new URL(u).searchParams);
    assert.ok(params.every((p) => p.get("hl") === "mr" && p.get("gl") === "in"));
    const queries = params.map((p) => p.get("q"));
    assert.ok(queries.includes("dentist kothrud"));
    assert.ok(queries.includes("dentist पुणे"));
  });
});

describe("pincode importer", () => {
  const csv = `circlename,regionname,divisionname,officename,pincode,officetype,delivery,district,statename,latitude,longitude
Maharashtra,Pune,Pune City,Kothrud S.O,411038,S.O,Delivery,PUNE,MAHARASHTRA,18.5074,73.8077
Maharashtra,Pune,Pune City,Karve Nagar B.O,411038,B.O,Delivery,PUNE,MAHARASHTRA,NA,NA
Maharashtra,Pune,Pune City,Bad Row,41103,S.O,Delivery,PUNE,MAHARASHTRA,1,1
Nowhere,X,X,Mystery S.O,500001,S.O,Delivery,X,ATLANTIS,1,1`;
  it("groups offices by PIN and maps the state", () => {
    const pins = buildPins(parseCsv(csv));
    assert.deepEqual(Object.keys(pins), ["411038"]);
    assert.equal(pins["411038"].stateCode, "IN-MH");
    assert.equal(pins["411038"].district, "Pune");
    assert.deepEqual(pins["411038"].offices, ["Kothrud", "Karve Nagar"]);
    assert.equal(pins["411038"].lat, 18.5074);
  });
});
