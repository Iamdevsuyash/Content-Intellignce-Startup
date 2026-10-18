/** Service areas: PIN lookup, the WorkspaceLocation model, region keys and the PIN importer. No network. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPins, parseCsv } from "../scripts/import-pincodes";
import { StaticRepository } from "../src/lib/data/static-repository";
import { defaultLanguages, isPincode, lookupPincode, stateFromPin } from "../src/lib/trends/location/pincode";
import { cityRegionKey, parseLocation, resolvePincode } from "../src/lib/trends/location/resolve";
import { buildWorkspaceLocation, canonicalCity, locationFromFreeText } from "../src/lib/trends/location/workspace-location";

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

describe("workspace location model", () => {
  it("builds a location from a PIN, with default languages", () => {
    const l = buildWorkspaceLocation({ pincode: "411038", locality: "Kothrud", confirm: true, now: Date.parse("2026-10-18T00:00:00Z") })!;
    assert.deepEqual([l.stateCode, l.stateName, l.city, l.cityCanonical, l.geoSource], ["IN-MH", "Maharashtra", "Pune", "Pune", "pincode"]);
    assert.deepEqual(l.customerLanguages, ["mr", "hi", "en"]);
    assert.equal(l.serviceRadiusKm, 10);
    assert.equal(l.confirmedAt, "2026-10-18T00:00:00.000Z");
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
});

describe("resolving", () => {
  const offline = (async () => {
    throw new Error("offline");
  }) as typeof fetch;

  it("parses free text with the static tables", () => {
    assert.deepEqual(parseLocation("Varanasi, Uttar Pradesh"), { city: "Varanasi", region: "Uttar Pradesh", regionCode: "IN-UP", country: "IN" });
    assert.equal(parseLocation("pune").regionCode, "IN-MH", "well-known city without its state");
    assert.equal(parseLocation("<kolkata, westbengal").regionCode, "IN-WB", "typed input");
    assert.equal(parseLocation("Atlantis").regionCode, undefined);
  });
  it("keys a city under its state", () => {
    assert.equal(cityRegionKey("IN-MH", "Navi Mumbai"), "IN-MH:navi-mumbai");
  });
  it("PIN resolution works offline and adds locality names when the geocoder answers", async () => {
    const off = await resolvePincode("411038", offline);
    assert.equal(off.lookup?.city, "Pune");
    assert.deepEqual(off.localities, []);
    assert.deepEqual(off.languages, ["mr", "hi", "en"]);

    const geocoder = (async () => Response.json({ results: [{ name: "Kothrud", latitude: 18.5, longitude: 73.8, country_code: "IN", admin1: "Maharashtra" }, { name: "Karve Nagar", latitude: 18.49, longitude: 73.81, country_code: "IN" }, { name: "Elsewhere", latitude: 1, longitude: 1, country_code: "US" }] })) as typeof fetch;
    const on = await resolvePincode("411038", geocoder);
    assert.deepEqual(on.localities, ["Kothrud", "Karve Nagar"]);
    assert.equal((await resolvePincode("12", offline)).lookup, null);
  });
  it("the primary location persists, one row per workspace", async () => {
    const repo = new StaticRepository();
    assert.equal(await repo.getWorkspaceLocation("w1"), null);
    const saved = await repo.saveWorkspaceLocation("w1", buildWorkspaceLocation({ pincode: "411038", confirm: true })!);
    assert.equal(saved.workspaceId, "w1");
    const again = await repo.saveWorkspaceLocation("w1", buildWorkspaceLocation({ pincode: "700001", confirm: true })!);
    assert.equal(again.id, saved.id);
    assert.equal((await repo.getWorkspaceLocation("w1"))?.cityCanonical, "Kolkata");
    assert.equal((await repo.listWorkspaceLocations()).length, 1);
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
