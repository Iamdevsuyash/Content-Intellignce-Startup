/** A Content Ideas trend carried into a post: the snapshot the stages get, and the prompt lines it adds. No network. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { trendPromptLines } from "../src/lib/pipeline/text";
import { toTrendBrief } from "../src/lib/trends/brief";
import { solemnNames } from "../src/lib/trends/events";
import type { TrendBrief } from "../src/lib/types";

const brief: TrendBrief = {
  id: "trd_1",
  name: "Varanasi Air Quality & Health",
  angle: "Smog season in Varanasi dries the mouth; a timely moment for gentle oral-care advice.",
  hashtags: ["#VaranasiAQI", "#OralHealth"],
  solemn: false,
};

describe("trend → post", () => {
  it("adds nothing to a post that did not start from a trend", () => {
    assert.deepEqual(trendPromptLines(undefined), []);
    assert.deepEqual(trendPromptLines(undefined, { visual: true }), []);
  });

  it("gives the copy stages the trend, its angle and its hashtags", () => {
    const lines = trendPromptLines(brief);
    assert.ok(lines[0].includes(`"${brief.name}"`) && lines[0].includes(brief.angle));
    assert.ok(lines.some((l) => l.includes("#VaranasiAQI #OralHealth")));
    assert.ok(lines.some((l) => /never invent facts/i.test(l)));
    assert.equal(lines.some((l) => /solemn/i.test(l)), false);
  });

  it("keeps hashtags out of the art direction", () => {
    const lines = trendPromptLines(brief, { visual: true });
    assert.ok(lines[0].includes(brief.name));
    assert.equal(lines.some((l) => l.includes("#")), false);
  });

  it("asks for a respectful message on a solemn occasion", () => {
    assert.ok(trendPromptLines({ ...brief, solemn: true }).some((l) => /solemn occasion.*no offers/i.test(l)));
    assert.ok(trendPromptLines({ ...brief, solemn: true }, { visual: true }).some((l) => /solemn occasion/i.test(l)));
  });

  it("builds the snapshot from the trend row and spots solemn occasions by name", () => {
    const row = { id: "trd_2", name: "Pitru Paksha remembrance", description: "Families remember their ancestors this fortnight.", relatedHashtags: ["#a", "#b", "#c", "#d", "#e", "#f"] };
    const b = toTrendBrief(row, solemnNames());
    assert.equal(b.solemn, true);
    assert.equal(b.angle, row.description);
    assert.equal(b.hashtags.length, 5, "a handful of hashtags, not all of them");
    assert.equal(toTrendBrief({ ...row, name: "Diwali Smile Preparation", description: "Sweets season." }, solemnNames()).solemn, false);
  });
});
