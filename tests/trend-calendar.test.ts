import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectSignals } from "../src/lib/trend-intel/collect";
import { BUNDLED_EVENTS, eventSignals, eventTiming, festivalAllowlist, matchEventLocation, mergeEvents, type LocalEvent } from "../src/lib/trend-intel/events";
import { parseLocation } from "../src/lib/trend-intel/location";
import { rankSignals, safetyCheck } from "../src/lib/trend-intel/rank";
import { resetTrendStore } from "../src/lib/trend-intel/store";
import type { TrendQuery } from "../src/lib/trend-intel/types";
import { validateEvents } from "../scripts/seed-local-events";

// Never touch a real database from tests, even when .env sets DATABASE_URL.
process.env.SITARE_FORCE_STATIC = "true";

const IST = (iso: string) => Date.parse(`${iso}T09:00:00+05:30`);
const kolkata = parseLocation("Kolkata, West Bengal");
const pune = parseLocation("Pune, Maharashtra");
const varanasi = parseLocation("Varanasi, Uttar Pradesh");
const kochi = parseLocation("Kochi, Kerala");

const event = (over: Partial<LocalEvent> = {}): LocalEvent => ({
  id: "t",
  name: "Test Fest",
  aliases: [],
  kind: "festival",
  states: [],
  cities: [],
  startDate: "2026-11-08",
  endDate: "2026-11-08",
  year: 2026,
  leadDays: 20,
  peakDays: 2,
  industryAffinity: {},
  sensitivity: "celebration",
  source: "test",
  ...over,
});

describe("event timing", () => {
  it("momentum = 100 * (1 - daysToStart / leadDays), clamped", () => {
    const e = event({ leadDays: 20, peakDays: 2 });
    // 10 days before the start (midnight IST) -> halfway
    const t = eventTiming(e, Date.parse("2026-10-29T00:00:00+05:30"));
    assert.ok(t);
    assert.equal(t.momentum, 50);
    assert.equal(t.running, false);
  });
  it("is pinned to 100 inside peakDays and while the event runs", () => {
    const e = event({ leadDays: 20, peakDays: 2 });
    assert.equal(eventTiming(e, Date.parse("2026-11-06T12:00:00+05:30"))?.momentum, 100);
    const running = eventTiming(e, IST("2026-11-08"));
    assert.equal(running?.momentum, 100);
    assert.equal(running?.running, true);
  });
  it("is null before the lead window and after the event", () => {
    const e = event({ leadDays: 20 });
    assert.equal(eventTiming(e, Date.parse("2026-10-10T00:00:00+05:30")), null);
    assert.equal(eventTiming(e, Date.parse("2026-11-09T00:00:01+05:30")), null);
  });
  it("is monotonic as the date approaches", () => {
    const e = event({ leadDays: 30, peakDays: 3 });
    let prev = -1;
    for (let d = 29; d >= 0; d--) {
      const m = eventTiming(e, Date.parse("2026-11-08T00:00:00+05:30") - d * 86_400_000)?.momentum ?? -1;
      assert.ok(m >= prev, `day ${d}: ${m} < ${prev}`);
      prev = m;
    }
  });
});

describe("event geography", () => {
  it("city beats state beats national", () => {
    assert.deepEqual(matchEventLocation(event({ cities: ["kolkata"], states: ["IN-WB"] }), kolkata), { level: "city", geoLevel: "city" });
    assert.deepEqual(matchEventLocation(event({ states: ["IN-WB"] }), kolkata), { level: "region", geoLevel: "state" });
    assert.deepEqual(matchEventLocation(event(), kolkata), { level: "country", geoLevel: "country" });
    assert.equal(matchEventLocation(event({ states: ["IN-WB"] }), pune), null);
    assert.equal(matchEventLocation(event({ cities: ["kolkata"] }), pune), null);
  });

  const names = (loc: typeof pune, now: string) => eventSignals(BUNDLED_EVENTS, loc, "restaurant", IST(now)).map((s) => s.title);

  it("Durga Puja is local to Kolkata, not Pune", () => {
    assert.ok(names(kolkata, "2026-10-12").includes("Durga Puja"));
    assert.ok(!names(pune, "2026-10-12").includes("Durga Puja"));
  });
  it("Ganeshotsav is city-level in Pune and absent in Kolkata", () => {
    const s = eventSignals(BUNDLED_EVENTS, pune, "restaurant", IST("2026-09-05")).find((x) => x.title === "Ganesh Chaturthi");
    assert.equal(s?.geoLevel, "city");
    assert.equal(s?.geoKey, "IN-MH:pune");
    assert.ok(!names(kolkata, "2026-09-05").includes("Ganesh Chaturthi"));
  });
  it("Onam is Kerala only and Chhath reaches eastern UP cities", () => {
    assert.ok(names(kochi, "2026-08-10").includes("Onam"));
    assert.ok(!names(pune, "2026-08-10").includes("Onam"));
    assert.ok(names(varanasi, "2026-11-01").includes("Chhath Puja"));
    assert.ok(!names(parseLocation("Lucknow, Uttar Pradesh"), "2026-11-01").includes("Chhath Puja"));
  });
  it("Diwali applies everywhere and a duplicate festival keeps the most local row", () => {
    for (const loc of [kolkata, pune, kochi]) assert.ok(names(loc, "2026-10-20").includes("Diwali"));
    const s = eventSignals([event({ name: "Dup", id: "a", states: ["IN-MH"] }), event({ name: "Dup", id: "b", cities: ["pune"] })], pune, "x", IST("2026-11-01"));
    assert.equal(s.length, 1);
    assert.equal(s[0].geoLevel, "city");
  });
  it("signals carry momentum, sensitivity and industry affinity", () => {
    const [s] = eventSignals([event({ industryAffinity: { restaurant: 0.9 }, sensitivity: "solemn" })], pune, "restaurant", IST("2026-11-07"));
    assert.equal(s.kind, "event");
    assert.equal(s.source, "calendar");
    assert.equal(s.metrics.intensity, 100);
    assert.equal(s.affinity, 0.9);
    assert.equal(s.sensitivity, "solemn");
  });
});

describe("festival safety", () => {
  const allow = festivalAllowlist(BUNDLED_EVENTS);

  it("builds the allowlist from names and aliases", () => {
    assert.ok(allow.includes("durga puja"));
    assert.ok(allow.includes("deepavali"));
    assert.ok(allow.includes("holika dahan"));
  });
  it("does not block a festival on the plain religion rule", () => {
    assert.equal(safetyCheck("Durga Puja: Hindu rituals and pandal hopping in Kolkata").safe, false, "blocked without the allowlist");
    assert.equal(safetyCheck("Durga Puja: Hindu rituals and pandal hopping in Kolkata", allow).safe, true);
    assert.equal(safetyCheck("Eid Mubarak: Muslim families celebrate at the masjid", allow).safe, true);
  });
  it("still blocks conflict, violence, crime and politics around a festival", () => {
    for (const text of ["Diwali riot in the city", "Durga Puja pandal demolition row", "Ganpati procession stampede kills 5", "Holi: communal clash", "Diwali rally by political party", "Diwali theft arrest FIR"]) {
      assert.equal(safetyCheck(text, allow).safe, false, text);
    }
  });
  it("the allowlist does not help a non-festival religion story", () => {
    assert.equal(safetyCheck("Muslim and Hindu groups clash over mosque", allow).safe, false);
  });
  it("no longer blocks harmless words that used to trip the rules", () => {
    for (const text of ["heart attack warning signs every adult should know", "Holika Dahan bonfire safety tips", "birthday party smile makeover", "panic attack first aid"]) {
      assert.equal(safetyCheck(text).safe, true, text);
    }
  });
  it("still blocks the real thing", () => {
    for (const text of ["terror attack in the capital", "factory fire kills 12", "building fire engulfs market", "massive fire at hospital"]) {
      assert.equal(safetyCheck(text).safe, false, text);
    }
  });
});

describe("ranking calendar events", () => {
  const now = IST("2026-11-01");
  const signals = eventSignals(
    [event({ name: "Diwali", id: "d", aliases: ["Deepavali"] }), event({ name: "Pitru Paksha", id: "p", sensitivity: "solemn", industryAffinity: { restaurant: 0.1 } })],
    pune,
    "restaurant",
    now,
  );
  const ranked = rankSignals(signals, { keywords: [], industry: "restaurant", now, festivalAllowlist: festivalAllowlist(BUNDLED_EVENTS) });

  it("keeps events as separate, safe clusters", () => {
    assert.equal(ranked.length, 2);
    assert.ok(ranked.every((t) => t.safety.safe));
  });
  it("carries the solemn flag and affinity to the ranked trend", () => {
    const solemn = ranked.find((t) => t.title === "Pitru Paksha");
    assert.equal(solemn?.sensitivity, "solemn");
    assert.equal(solemn?.affinity, 0.1);
    assert.equal(ranked.find((t) => t.title === "Diwali")?.sensitivity, "celebration");
  });
  it("a solemn event passes safety even though 'shraddh' style rituals are not on any block list", () => {
    assert.equal(ranked.find((t) => t.title === "Pitru Paksha")?.safety.safe, true);
  });
});

describe("calendar data and source", () => {
  it("the bundled calendar is well-formed", () => {
    assert.deepEqual(validateEvents(BUNDLED_EVENTS), []);
  });
  it("covers the festivals named in the brief", () => {
    const names = new Set(BUNDLED_EVENTS.map((e) => e.name));
    for (const n of ["Durga Puja", "Ganesh Chaturthi", "Onam", "Pongal", "Chhath Puja", "Rongali Bihu", "Navratri", "Bathukamma", "Bonalu", "Mysuru Dasara", "Diwali", "Holi", "Eid al-Fitr", "Christmas"]) assert.ok(names.has(n), n);
  });
  it("mergeEvents lets database rows override bundled ones by id", () => {
    const merged = mergeEvents([{ ...BUNDLED_EVENTS[0], name: "Changed" }]);
    assert.equal(merged.find((e) => e.id === BUNDLED_EVENTS[0].id)?.name, "Changed");
    assert.equal(merged.length, BUNDLED_EVENTS.length);
  });

  it("collectSignals returns calendar signals for the query date, offline", async () => {
    resetTrendStore();
    const q: TrendQuery = { location: kolkata, industry: "beauty", keywords: [], seedHashtags: [], subreddits: [], limit: 10, now: IST("2026-10-12") };
    const { signals, reports } = await collectSignals(q, { sources: ["calendar"] });
    assert.equal(reports[0].status, "ok");
    assert.equal(reports[0].via, "bundled");
    const puja = signals.find((s) => s.title === "Durga Puja");
    assert.ok(puja);
    assert.equal(puja.geoLevel, "city");
    assert.equal(puja.affinity, 1);
    assert.ok(signals.some((s) => s.title === "Diwali"));
  });
});
