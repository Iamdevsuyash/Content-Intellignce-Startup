/** Google Business Profile updates: the text Google accepts, the button and the image frame. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkCompliance } from "../src/lib/compliance";
import { containRect, GOOGLE_POST_IMAGE, GOOGLE_POST_MAX_CHARS, googleButtonFor, googlePostText } from "../src/lib/google-post";

describe("googlePostText", () => {
  it("drops hashtags and phone numbers, with their labels, and says so", () => {
    const { text, removed } = googlePostText({
      caption: "Bleeding gums are often the first sign of gum disease. Brush gently twice a day. Call us on +91 98765 43210 #dentaltips #oralhealth\n\n#lucknow #smile",
    });
    assert.equal(text, "Bleeding gums are often the first sign of gum disease. Brush gently twice a day.");
    assert.deepEqual(removed, { hashtags: 4, phones: 1, trimmed: false });
  });

  it("recognises the usual ways Indian numbers are written", () => {
    for (const phone of ["9876543210", "98765-43210", "+919876543210", "0522 297 8529", "WhatsApp: 98765 43210", "Phone - 0522-2978529"]) {
      const { text, removed } = googlePostText({ caption: `Open Monday to Saturday. ${phone}` });
      assert.equal(removed.phones, 1, phone);
      assert.equal(text, "Open Monday to Saturday.", phone);
    }
  });

  it("leaves other numbers alone", () => {
    const caption = "Drink 8 glasses of water. Brush for 2 minutes, twice a day. Open 10 am to 7 pm. Clinic since 2015.";
    assert.deepEqual(googlePostText({ caption }), { text: caption, removed: { hashtags: 0, phones: 0, trimmed: false } });
  });

  it("puts the headline first unless the caption already has it", () => {
    assert.equal(googlePostText({ caption: "Here is why.", headline: "Why gums bleed" }).text, "Why gums bleed\n\nHere is why.");
    assert.equal(googlePostText({ caption: "Why gums bleed: here is why.", headline: "Why gums bleed" }).text, "Why gums bleed: here is why.");
  });

  it("keeps Hindi intact", () => {
    const { text } = googlePostText({ caption: "सर्दियों में दाँतों में झनझनाहट क्यों होती है? गुनगुने पानी से कुल्ला करें। #दाँत #सेहत" });
    assert.equal(text, "सर्दियों में दाँतों में झनझनाहट क्यों होती है? गुनगुने पानी से कुल्ला करें।");
  });

  it("stays within Google's limit, cutting at a sentence end", () => {
    const sentence = "Gentle brushing twice a day keeps gums healthy. ";
    const { text, removed } = googlePostText({ caption: sentence.repeat(60) });
    assert.ok(removed.trimmed);
    assert.ok([...text].length <= GOOGLE_POST_MAX_CHARS);
    assert.ok(text.endsWith("healthy."));
  });
});

describe("googleButtonFor", () => {
  it("gives clinics Learn more, which the advertising rules allow", () => {
    for (const industry of ["healthcare-dental", "healthcare-physio", "healthcare-homeopathy"] as const) assert.equal(googleButtonFor(industry, true), "learn_more");
    // "Book now" and "Call now" are what the clinic rules flag as soliciting patients.
    assert.ok(checkCompliance(["Book now", "Call now"], "nmc-india").some((f) => f.ruleId === "solicitation"));
    assert.deepEqual(checkCompliance(["Learn more"], "nmc-india"), []);
  });

  it("gives other businesses the button that fits them", () => {
    assert.equal(googleButtonFor("restaurant", false), "order");
    assert.equal(googleButtonFor("beauty", false), "book");
    assert.equal(googleButtonFor("personal-brand", false), "learn_more");
  });
});

describe("containRect", () => {
  it("places a 4:5 post whole and centred in Google's 4:3 frame", () => {
    assert.deepEqual(containRect({ width: 1080, height: 1350 }, GOOGLE_POST_IMAGE), { x: 240, y: 0, width: 720, height: 900 });
  });

  it("fits a wide picture by width", () => {
    assert.deepEqual(containRect({ width: 1600, height: 900 }, GOOGLE_POST_IMAGE), { x: 0, y: 113, width: 1200, height: 675 });
  });
});
