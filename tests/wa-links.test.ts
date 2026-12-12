/**
 * WhatsApp tracking links: codes, the chat message, the business's number, which requests count as a
 * tap, one link per post, and following a link.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemoryWaLinkStore } from "../src/lib/wa-links/memory-store";
import { CODE_LENGTH, countsAsTap, isCode, linkLabel, newCode, prefillMessage, waNumber, waUrl } from "../src/lib/wa-links/rules";
import { followLink, getOrCreateLink } from "../src/lib/wa-links/service";

const PHONE_UA = "Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const tap = { method: "GET", userAgent: PHONE_UA, seenBefore: false };
const req = { workspaceId: "w1", generationId: "g1", topic: "Root canal myths", language: "en" as const };

describe("codes and messages", () => {
  it("makes short codes without look-alike characters", () => {
    const codes = new Set(Array.from({ length: 500 }, newCode));
    assert.ok(codes.size > 495);
    for (const code of codes) {
      assert.equal(code.length, CODE_LENGTH);
      assert.ok(isCode(code), code);
      assert.doesNotMatch(code, /[01ilo]/);
    }
    for (const bad of ["", "abc", "ABCDEFG", "abcdefgh", "abc/def", "abcde0g", "../../x"]) assert.equal(isCode(bad), false, bad);
  });

  it("names the post and carries the reference, in English and Hindi", () => {
    assert.equal(prefillMessage("Root canal myths", "k7q2mxa", "en"), 'Hi! I saw your post "Root canal myths" and would like to know more. (Ref K7Q2MXA)');
    assert.equal(prefillMessage("दांतों की सफ़ाई", "k7q2mxa", "hi"), 'नमस्ते! मैंने आपकी पोस्ट "दांतों की सफ़ाई" देखी, मुझे और जानकारी चाहिए। (Ref K7Q2MXA)');
    assert.equal(prefillMessage("", "k7q2mxa", "en"), "Hi! I saw your post and would like to know more. (Ref K7Q2MXA)");
  });

  it("keeps the label short and on one line", () => {
    assert.equal(linkLabel("  Knee   pain\nafter  running "), "Knee pain after running");
    const long = linkLabel("x".repeat(80));
    assert.equal([...long].length, 60);
    assert.ok(long.endsWith("…"));
  });

  it("turns the saved number into a WhatsApp number", () => {
    assert.equal(waNumber("9876543210"), "919876543210");
    assert.equal(waNumber("098765 43210"), "919876543210");
    assert.equal(waNumber("+91 98765 43210"), "919876543210");
    assert.equal(waNumber("+44 7911 123456"), "447911123456");
    for (const bad of ["", "12345", "0522 123"]) assert.equal(waNumber(bad), null, bad);
    assert.equal(waUrl("919876543210", "Hi & bye?"), "https://wa.me/919876543210?text=Hi%20%26%20bye%3F");
  });
});

describe("what counts as a tap", () => {
  it("counts a person on a phone or a desktop browser", () => {
    assert.equal(countsAsTap(tap), true);
    assert.equal(countsAsTap({ ...tap, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0" }), true);
    assert.equal(countsAsTap({ ...tap, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0" }), true);
  });

  it("does not count link previews, crawlers, scripts, repeats or HEAD requests", () => {
    for (const ua of ["WhatsApp/2.24.1 A", "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)", "Googlebot/2.1", "TelegramBot (like TwitterBot)", "curl/8.4.0", "python-requests/2.31", "Mozilla/5.0 HeadlessChrome/120", ""]) {
      assert.equal(countsAsTap({ ...tap, userAgent: ua }), false, ua);
    }
    assert.equal(countsAsTap({ ...tap, seenBefore: true }), false);
    assert.equal(countsAsTap({ ...tap, method: "HEAD" }), false);
  });
});

describe("one link per post", () => {
  it("makes the link once and returns the same one after", async () => {
    const store = new MemoryWaLinkStore();
    const a = await getOrCreateLink(store, req);
    const b = await getOrCreateLink(store, req);
    assert.equal(a.id, b.id);
    assert.equal(a.label, "Root canal myths");
    assert.ok(a.message.includes(`Ref ${a.code.toUpperCase()}`));
    assert.equal((await store.list("w1")).length, 1);
  });

  it("ends with one link when two requests race, and retries a code that is taken", async () => {
    const store = new MemoryWaLinkStore();
    const [a, b] = await Promise.all([getOrCreateLink(store, req), getOrCreateLink(store, req)]);
    assert.equal(a.id, b.id);
    const taken = (await store.list("w1"))[0].code;
    const codes = [taken, "abcdefg"];
    const other = await getOrCreateLink(store, { ...req, generationId: "g2" }, () => codes.shift()!);
    assert.equal(other.code, "abcdefg");
  });

  it("keeps each business's links apart", async () => {
    const store = new MemoryWaLinkStore();
    await getOrCreateLink(store, req);
    assert.equal(await store.findByGeneration("w2", "g1"), null);
    const theirs = await getOrCreateLink(store, { ...req, workspaceId: "w2" });
    assert.equal(theirs.workspaceId, "w2");
    assert.deepEqual((await store.list("w1")).map((l) => l.workspaceId), ["w1"]);
  });
});

describe("following a link", () => {
  const setup = async (number: string | null = "9876543210") => {
    const store = new MemoryWaLinkStore();
    const link = await getOrCreateLink(store, req);
    const deps = { store, numberFor: async () => number, now: new Date("2026-12-12T10:00:00Z") };
    return { store, link, deps };
  };

  it("opens the chat with the message and counts the tap", async () => {
    const { store, link, deps } = await setup();
    const result = await followLink(link.code, tap, deps);
    assert.deepEqual(result, { kind: "redirect", location: waUrl("919876543210", link.message), counted: true });
    const after = await store.findByCode(link.code);
    assert.equal(after?.clicks, 1);
    assert.equal(after?.lastClickAt, "2026-12-12T10:00:00.000Z");
  });

  it("still opens the chat for a preview or a repeat, without counting it", async () => {
    const { store, link, deps } = await setup();
    assert.equal((await followLink(link.code, { ...tap, userAgent: "WhatsApp/2.24" }, deps)).kind, "redirect");
    assert.equal((await followLink(link.code, { ...tap, seenBefore: true }, deps)).kind, "redirect");
    assert.equal((await store.findByCode(link.code))?.clicks, 0);
  });

  it("says so when the link is unknown or the business has no number", async () => {
    const { link, deps } = await setup(null);
    assert.deepEqual(await followLink("zzzzzzz", tap, deps), { kind: "not_found" });
    assert.deepEqual(await followLink(link.code, tap, deps), { kind: "no_number" });
  });
});
