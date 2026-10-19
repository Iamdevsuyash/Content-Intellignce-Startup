/** The bundled festival calendar and which trend regions its events belong to. No network. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateEvents } from "../scripts/seed-local-events";
import { BUNDLED_EVENTS, eventAppliesTo, festivalNames, isUpcoming, mergeEvents, upcomingCelebrations } from "../src/lib/trends/events";
import type { LocalEvent } from "../src/lib/types";

const at = (iso: string) => Date.parse(`${iso}T06:00:00+05:30`);
const byId = (id: string) => BUNDLED_EVENTS.find((e) => e.id === id)!;

describe("festival calendar", () => {
  it("bundled files are valid", () => {
    assert.deepEqual(validateEvents(BUNDLED_EVENTS), []);
    assert.ok(BUNDLED_EVENTS.length > 30);
  });

  it("an event is upcoming from its lead time until its last day ends", () => {
    const diwali = byId("2026-diwali"); // 2026-11-08, 30 days lead
    assert.equal(isUpcoming(diwali, at("2026-10-01")), false, "before the lead time");
    assert.equal(isUpcoming(diwali, at("2026-10-18")), true);
    assert.equal(isUpcoming(diwali, at(diwali.endDate)), true, "on its last day");
    assert.equal(isUpcoming(diwali, at("2026-11-20")), false, "over");
  });

  it("national, state and city events belong to their regions", () => {
    const diwali = byId("2026-diwali");
    assert.ok(eventAppliesTo(diwali, "IN"));
    assert.equal(eventAppliesTo(diwali, "IN-WB"), false, "a national event is stored once, under the country");

    const ganesh = byId("2026-ganesh-chaturthi"); // IN-MH + Mumbai, Pune…
    assert.ok(eventAppliesTo(ganesh, "IN-MH"));
    assert.ok(eventAppliesTo(ganesh, "IN-MH:pune"));
    assert.equal(eventAppliesTo(ganesh, "IN"), false);
    assert.equal(eventAppliesTo(ganesh, "IN-KA"), false);

    const chhath = byId("2026-chhath"); // Bihar, Jharkhand, Delhi + Varanasi by name
    assert.ok(eventAppliesTo(chhath, "IN-UP:varanasi"));
    assert.equal(eventAppliesTo(chhath, "IN-UP"), false, "the rest of Uttar Pradesh is not listed");
  });

  it("database rows extend and override the bundled calendar", () => {
    const extra: LocalEvent = { ...byId("2026-diwali"), startDate: "2026-11-09", endDate: "2026-11-09" };
    const local: LocalEvent = { ...extra, id: "2026-kashi-dev-deepawali", name: "Dev Deepawali", aliases: [], states: [], cities: ["varanasi"] };
    const merged = mergeEvents([extra, local]);
    assert.equal(merged.length, BUNDLED_EVENTS.length + 1);
    assert.equal(merged.find((e) => e.id === "2026-diwali")?.startDate, "2026-11-09");
  });

  it("offers the celebrations coming up in a business's regions, soonest first, never solemn ones", () => {
    const varanasi = ["IN", "IN-UP", "IN-UP:varanasi"];
    const names = (iso: string, regions: string[]) => upcomingCelebrations(BUNDLED_EVENTS, regions, at(iso), 5).map((e) => e.name);
    const october = names("2026-10-19", varanasi);
    assert.ok(october.indexOf("Dussehra") < october.indexOf("Diwali"), "soonest first");
    assert.ok(october.includes("Karwa Chauth"), "a state festival in Uttar Pradesh");
    assert.equal(names("2026-10-19", ["IN", "IN-WB", "IN-WB:kolkata"]).includes("Karwa Chauth"), false, "not listed for West Bengal");
    const lateSeptember = names("2026-09-28", varanasi);
    assert.equal(lateSeptember.includes("Pitru Paksha"), false, "solemn");
    assert.equal(lateSeptember.includes("Gandhi Jayanti"), false, "solemn");
    assert.equal(upcomingCelebrations(BUNDLED_EVENTS, varanasi, at("2026-10-19"), 2).length, 2, "at most the limit");
  });

  it("lists festival names and aliases for the safety filter", () => {
    const names = festivalNames();
    assert.ok(names.includes("diwali"));
    assert.ok(names.includes("holi"));
  });
});
