/** Google Autocomplete source: parsing a saved response and the fetch loop (no network). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { autocompleteSource, buildSeeds, createAutocompleteSource, parseAutocomplete } from "../src/lib/trends/sources/autocomplete";
import { SourceRateLimitedError } from "../src/lib/trends/sources/types";
import type { TopicQuery } from "../src/lib/trends/topics";

const fixture = readFileSync(path.join(import.meta.dirname, "fixtures", "google-autocomplete.json"), "utf8");

describe("Google Autocomplete parsing", () => {
  it("turns a real response (fetched 2026-10-14) into demand signals tagged with the industry", () => {
    const signals = parseAutocomplete(fixture, "dentist in lucknow", "IN", "healthcare-dental");
    assert.equal(signals.length, 6, "capped at six per seed; the seed itself is dropped");
    assert.deepEqual(signals.map((s) => s.title).slice(0, 3), ["dentist in lucknow near me", "dentist in lucknow aliganj", "dentist in lucknow gomti nagar"]);
    for (const s of signals) {
      assert.equal(s.kind, "demand");
      assert.equal(s.source, "autocomplete");
      assert.equal(s.topic, "healthcare-dental");
      assert.equal(s.region, "IN");
      assert.equal(s.traffic, 0);
      assert.deepEqual(s.newsItems, []);
    }
    assert.equal(signals[1].key, "aliganj dentist lucknow");
  });

  it("drops suggestions that only repeat the seed with punctuation or case", () => {
    const body = JSON.stringify(["Dentist near me", ["dentist near me", "Dentist, near me!", "", 5, "dentist near me open now"]]);
    assert.deepEqual(parseAutocomplete(body, "dentist near me", "IN", "healthcare-dental").map((s) => s.title), ["dentist near me open now"]);
  });

  it("returns nothing for junk", () => {
    for (const body of ["", "<html>blocked</html>", "null", "{}", '["q"]', '["q", "not a list"]']) assert.deepEqual(parseAutocomplete(body, "q", "IN", "fitness"), [], body);
  });
});

describe("Google Autocomplete seeds", () => {
  it("combines the first two terms with each city (max 3), plus near-me, cost and tips", () => {
    const topics: TopicQuery[] = [{ topic: "healthcare-dental", terms: ["dental", "dentist", "teeth"], places: ["lucknow", "kanpur", "noida", "agra"] }];
    const queries = buildSeeds(topics).map((s) => s.query);
    assert.equal(queries.length, 2 * (3 * 2 + 1) + 2);
    assert.ok(queries.includes("dental in lucknow") && queries.includes("best dentist in noida") && queries.includes("dentist near me"));
    assert.ok(queries.includes("dental cost") && queries.includes("dental tips"));
    assert.ok(!queries.some((q) => q.includes("agra") || q.includes("teeth")));
  });

  it("falls back to place-free queries when no city is known", () => {
    const queries = buildSeeds([{ topic: "fitness", terms: ["gym"], places: [] }]).map((s) => s.query);
    assert.deepEqual(queries, ["gym near me", "gym cost", "gym tips"]);
  });
});

describe("Google Autocomplete fetching", () => {
  const topics: TopicQuery[] = [{ topic: "healthcare-dental", terms: ["dentist"], places: ["lucknow"] }];
  const stubFetch = (responses: [number, string][]) => {
    const calls: string[] = [];
    const impl = (async (url: string) => {
      calls.push(url);
      const [status, body] = responses[calls.length - 1] ?? [200, "[]"];
      return new Response(body, { status });
    }) as unknown as typeof fetch;
    return { impl, calls };
  };
  const ctx = (fetchImpl: typeof fetch, deadline = Date.now() + 60_000) => ({ region: "IN", topics, now: new Date(), fetch: fetchImpl, deadline });
  const answer = (...s: string[]) => JSON.stringify(["q", s]);

  it("asks per seed with the country and dedupes across seeds", async () => {
    const { impl, calls } = stubFetch([[200, answer("dentist in lucknow aliganj", "dentist aliganj lucknow")], [200, answer("best dentist in lucknow cost")]]);
    const signals = await createAutocompleteSource(0).fetch(ctx(impl));
    assert.match(calls[0], /gl=in&q=dentist%20in%20lucknow$/);
    assert.deepEqual(signals.map((s) => s.title), ["dentist in lucknow aliganj", "best dentist in lucknow cost"], "same words in another order are one signal");
  });

  it("stops at the query cap", async () => {
    process.env.TRENDS_AUTOCOMPLETE_MAX_QUERIES = "2";
    try {
      const { impl, calls } = stubFetch([]);
      await createAutocompleteSource(0).fetch(ctx(impl));
      assert.equal(calls.length, 2);
    } finally {
      delete process.env.TRENDS_AUTOCOMPLETE_MAX_QUERIES;
    }
  });

  it("does not start a request that could run past the deadline", async () => {
    const { impl, calls } = stubFetch([[200, answer("dentist in lucknow aliganj")]]);
    const signals = await createAutocompleteSource(0).fetch(ctx(impl, Date.now() + 5_000));
    assert.equal(calls.length, 1);
    assert.equal(signals.length, 1);
  });

  it("keeps earlier results on a later 429, and reports a 429 on the first request", async () => {
    const { impl, calls } = stubFetch([[200, answer("dentist in lucknow aliganj")], [429, "slow down"]]);
    const signals = await createAutocompleteSource(0).fetch(ctx(impl));
    assert.equal(calls.length, 2, "stops after the 429");
    assert.equal(signals.length, 1);
    await assert.rejects(createAutocompleteSource(0).fetch(ctx(stubFetch([[429, "slow down"]]).impl)), SourceRateLimitedError);
  });

  it("is enabled for countries only, and can be switched off", () => {
    assert.equal(autocompleteSource.supports("IN"), true);
    assert.equal(autocompleteSource.supports("IN-UP"), false);
    process.env.TRENDS_AUTOCOMPLETE_DISABLED = "true";
    try {
      assert.equal(autocompleteSource.enabled(), false);
    } finally {
      delete process.env.TRENDS_AUTOCOMPLETE_DISABLED;
    }
    assert.equal(autocompleteSource.enabled(), true);
  });
});
