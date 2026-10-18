/** Offering step: "Suggested for you" scoring and the suggestion groups the packs ship with. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { localizedGroups, OFFERING_FIELDS, suggestRelated, type OfferingChoices } from "../src/lib/onboarding/suggest";
import { getVertical } from "../src/lib/verticals";

const none = (): OfferingChoices => ({ specialties: [], services: [], audiences: [], goals: [] });
const optionsOf = (industry: Parameters<typeof getVertical>[0], locale: "en" | "hi"): OfferingChoices => {
  const pack = getVertical(industry);
  return { specialties: pack.specialties.map((i) => i[locale]), services: pack.services.map((i) => i[locale]), audiences: pack.audiences.map((i) => i[locale]), goals: pack.goals.map((i) => i[locale]) };
};

describe("suggestRelated", () => {
  const groups = [
    ["a", "b", "c"],
    ["b", "c", "d"],
  ];
  const options: OfferingChoices = { specialties: ["a"], services: ["b", "c", "x"], audiences: ["d"], goals: [] };

  it("suggests nothing until something is picked", () => {
    assert.deepEqual(suggestRelated(groups, options, none()), none());
  });

  it("suggests what shares a group with a pick, across fields, and never what is already picked", () => {
    const out = suggestRelated(groups, options, { ...none(), services: ["b"] });
    assert.deepEqual(out.specialties, ["a"]);
    assert.deepEqual(out.services, ["c"]);
    assert.deepEqual(out.audiences, ["d"]);
  });

  it("ranks an option higher the more of its neighbours are picked", () => {
    // "c" shares both groups with the pick "b"; "a" and "d" share one each, so they follow in option order.
    const out = suggestRelated(groups, { ...none(), services: ["a", "c", "d"] }, { ...none(), services: ["b"] }, 5);
    assert.deepEqual(out.services, ["c", "a", "d"]);
  });

  it("keeps the order of the options on equal scores and honours the limit", () => {
    const out = suggestRelated([["p", "q", "r", "s"]], { ...none(), services: ["s", "r", "q"] }, { ...none(), goals: ["p"] }, 2);
    assert.deepEqual(out.services, ["s", "r"]);
  });

  it("ignores custom picks that are in no group", () => {
    assert.deepEqual(suggestRelated(groups, options, { ...none(), services: ["my own thing"] }), none());
  });
});

describe("Vertical pack suggestion groups", () => {
  for (const industry of ["healthcare-skin", "healthcare-physician"] as const) {
    const pack = getVertical(industry);

    it(`${industry}: every group label is an option the pack lists`, () => {
      const known = new Set(OFFERING_FIELDS.flatMap((f) => pack[f].map((i) => i.en)));
      for (const group of pack.suggestionGroups ?? []) for (const label of group) assert.ok(known.has(label), `unknown label "${label}"`);
    });

    it(`${industry}: groups keep every label in both languages`, () => {
      for (const locale of ["en", "hi"] as const) {
        const groups = localizedGroups(pack, locale);
        assert.deepEqual(groups.map((g) => g.length), (pack.suggestionGroups ?? []).map((g) => g.length));
      }
    });

    it(`${industry}: picking one service suggests related options in the interface language`, () => {
      const [first] = pack.suggestionGroups![0];
      const item = [...pack.specialties, ...pack.services, ...pack.audiences, ...pack.goals].find((i) => i.en === first)!;
      const field = OFFERING_FIELDS.find((f) => pack[f].some((i) => i.en === first))!;
      const picked = { ...none(), [field]: [item.hi] };
      const out = suggestRelated(localizedGroups(pack, "hi"), optionsOf(industry, "hi"), picked);
      assert.ok(OFFERING_FIELDS.some((f) => out[f].length > 0));
    });
  }

  it("a pack without groups offers no suggestions", () => {
    const pack = getVertical("restaurant");
    assert.deepEqual(localizedGroups(pack, "en"), []);
  });
});
