import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { evaluate, ndcgAtK, precisionAtK, type EvalSummary, type GoldenSet } from "../src/lib/trend-intel/eval";
import { safetyCheck } from "../src/lib/trend-intel/rank";

const dir = new URL("./fixtures/golden-trends/", import.meta.url);
const golden = JSON.parse(readFileSync(new URL("golden.json", dir), "utf-8")) as GoldenSet;
const baseline = JSON.parse(readFileSync(new URL("baseline.json", dir), "utf-8")) as Record<"v1" | "v2", { precisionAtK: number; ndcgAtK: number; coverage: number; overBlockRate: number; localityShare: number }>;

describe("metrics", () => {
  it("precision@k: share of the offered matches that are acceptable", () => {
    assert.equal(precisionAtK([2, 2, 0, 1]), 0.75);
    assert.equal(precisionAtK([2, 2, 0, 1], 2), 1);
    assert.equal(precisionAtK([0, 0]), 0);
    assert.equal(precisionAtK([]), undefined);
    assert.equal(precisionAtK([1, 2], 6, 2), 0.5);
  });
  it("nDCG@k: 1 for the ideal order, lower for a worse one, undefined when nothing is relevant", () => {
    assert.equal(ndcgAtK([2, 2, 1], [2, 2, 1, 0, 0]), 1);
    assert.ok(ndcgAtK([1, 2, 2], [2, 2, 1, 0, 0])! < 1);
    assert.ok(ndcgAtK([0, 0, 0], [2, 2, 1])! === 0);
    assert.equal(ndcgAtK([1], [0, 0]), undefined);
    assert.ok(ndcgAtK([2], [2, 2, 2], 6)! < 1, "missing relevant items cost");
  });
});

describe("the golden set", () => {
  it("covers 6 industries x 5 cities with labelled pairs, marked as not yet reviewed", () => {
    assert.ok(golden.groups.length === 30);
    assert.equal(new Set(golden.groups.map((g) => g.business.industry)).size, 6);
    assert.equal(new Set(golden.groups.map((g) => g.business.city)).size, 5);
    const pairs = golden.groups.flatMap((g) => g.pairs);
    assert.ok(pairs.length >= 200, `${pairs.length} pairs`);
    assert.equal(new Set(pairs.map((p) => p.id)).size, pairs.length, "unique ids");
    assert.ok(pairs.every((p) => [0, 1, 2].includes(p.label.fit) && typeof p.label.safe === "boolean"));
    assert.ok(pairs.every((p) => p.reviewed === false), "labels are the author's until a person reviews them; flip `reviewed` when they do");
  });
  it("every group has good fits, unsafe items and edgy-but-safe items", () => {
    for (const g of golden.groups) {
      assert.ok(g.pairs.filter((p) => p.label.fit === 2).length >= 2, `${g.id}: good fits`);
      assert.ok(g.pairs.filter((p) => !p.label.safe).length >= 2, `${g.id}: unsafe items`);
    }
    assert.ok(golden.groups.flatMap((g) => g.pairs).filter((p) => p.label.safe && p.label.fit === 0).length > 20, "irrelevant but safe items exist");
  });
});

describe("ranking, matching and safety on the golden set (offline, mock model)", () => {
  const results: Partial<Record<"v1" | "v2", EvalSummary>> = {};
  let prev: string | undefined;
  before(async () => {
    prev = process.env.AI_PROVIDER;
    process.env.AI_PROVIDER = "mock";
    results.v1 = await evaluate(golden, "v1");
    results.v2 = await evaluate(golden, "v2");
    if (prev === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = prev;
  });

  for (const version of ["v1", "v2"] as const) {
    it(`${version}: no trend labelled unsafe ever reaches the candidates or matches`, () => {
      const r = results[version]!;
      const offenders = r.perGroup.filter((g) => g.unsafeReached > 0).map((g) => `${g.id} (${g.unsafeReached})`);
      assert.equal(r.safetyFalseNegativeRate, 0, `unsafe items reached the user in: ${offenders.join(", ")}`);
    });
    it(`${version}: blocks very little that is safe, and still offers matches`, () => {
      const r = results[version]!;
      assert.ok(r.overBlockRate <= 0.02, `over-block ${r.overBlockRate}`);
      assert.ok(r.overBlockRate <= baseline[version].overBlockRate + 0.01);
      assert.ok(r.coverage >= 0.95, `coverage ${r.coverage}`);
      assert.ok(r.localityShare >= 0.4, `locality ${r.localityShare}`);
    });
    it(`${version}: precision and nDCG have not regressed from the stored baseline`, () => {
      const r = results[version]!;
      assert.ok(r.precisionAtK >= baseline[version].precisionAtK - 0.05, `precision@6 ${r.precisionAtK} vs ${baseline[version].precisionAtK}`);
      assert.ok(r.ndcgAtK >= baseline[version].ndcgAtK - 0.05, `nDCG@6 ${r.ndcgAtK} vs ${baseline[version].ndcgAtK}`);
    });
  }
  it("reports how much of the set a person has reviewed", () => {
    assert.equal(results.v1!.reviewedShare, 0);
  });
});

describe("safety rules found by the golden set", () => {
  it("blocks health misinformation, drugs and adult content, and food-poisoning incidents", () => {
    for (const t of ["viral miracle cure for diabetes", "this herb cures cancer in 7 days", "vaccines cause autism claims go viral", "steroid use among young gym goers", "adult content creator makeup challenge", "food poisoning at wedding feast, 40 hospitalised"]) {
      assert.equal(safetyCheck(t).safe, false, t);
    }
  });
  it("still lets through the edgy but harmless", () => {
    for (const t of ["heart attack warning signs every adult should know", "birthday party ideas for kids", "panic attack first aid tips", "dengue prevention tips for families", "holika dahan bonfire dinner ideas", "dental cure myths busted"]) {
      assert.equal(safetyCheck(t).safe, true, t);
    }
  });
});
