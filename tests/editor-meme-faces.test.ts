/**
 * Famous meme pictures for the suggestions: parsing saved real image-search pages (fetched 2026-10-20), the filters
 * (on topic, safe, not a shop or a video thumbnail), the dialogue taken from a title, the cache, the download with
 * its fallback, and the three routes, through to a meme card drawn with the saved picture. No network: a fake fetch.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, describe, it } from "node:test";
import sharp from "sharp";
import type { resolveWorkspaceFromRequest } from "../src/lib/api";
import { getRepository } from "../src/lib/data";
import { defaultPlan } from "../src/lib/editor/default-plan";
import { insertMeme, memePartsOf } from "../src/lib/editor/meme-parts";
import { MemeError, drawMemeFrame } from "../src/lib/editor/meme-service";
import { MEME_FORMATS } from "../src/lib/editor/memes/catalogue";
import { handleFaceImage, handleFaceSave, handleFacesList, type PublicMemeFace, type SavedMemeFace } from "../src/lib/editor/memes/face-route";
import { FACES_BACKOFF_MS, FACES_CACHE_TTL_MS, FACES_PER_FORMAT, MAX_FACE_BYTES, dialogueOf, downloadMemeFace, facesFor, getMemeFaces, parseImageResults, resetMemeFacesCache, type ImageResult, type MemeFace } from "../src/lib/editor/memes/faces";
import { memeTitleSafe } from "../src/lib/editor/memes/trending";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-meme-faces-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
after(async () => rm(tmp, { recursive: true, force: true }));
afterEach(() => {
  resetMemeFacesCache();
  delete process.env.EDITOR_MEME_FACES_DISABLED;
});

const fixture = (name: string) => readFileSync(path.join(import.meta.dirname, "fixtures", name), "utf8");
const format = (id: string) => MEME_FORMATS.find((f) => f.id === id)!;
const baburao = format("baburao-style");
const result = (over: Partial<ImageResult>): ImageResult => ({ imageUrl: "https://humornama.com/a.jpg", thumbUrl: "https://ts1.mm.bing.net/th?id=OIP.a&pid=15.1", pageUrl: "https://humornama.com/a/", title: "Utha Le Re Baba - Babu Rao Meme Template", ...over });
const jpeg = (width: number, height: number, background = "#cc3300") => sharp({ create: { width, height, channels: 3, background } }).jpeg().toBuffer();

/** A fake network: the search answers with `page`, the search engine's copies with a picture, the sites as told. */
function network(page: string, opts: { site?: number; thumb?: () => Promise<Buffer> } = {}) {
  const calls: string[] = [];
  const fetchImpl = (async (input: string | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith("https://www.bing.com/images/search")) return new Response(page, { status: 200 });
    if (/\.mm\.bing\.net\//.test(url)) return new Response(new Uint8Array(await (opts.thumb ?? (() => jpeg(1080, 608)))()), { headers: { "content-type": "image/jpeg" } });
    return new Response("", { status: opts.site ?? 503 });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls, searches: () => calls.filter((u) => u.includes("bing.com/images")).length };
}

describe("the catalogue's face searches", () => {
  it("has a search for every format with one famous picture, and none for the everyday ones", () => {
    for (const f of MEME_FORMATS) {
      if (f.faceQuery === null) continue;
      assert.match(f.faceQuery, /meme template$/, f.id);
    }
    assert.deepEqual(MEME_FORMATS.filter((f) => f.faceQuery === null).map((f) => f.id), ["sharma-ji-ka-beta", "chai-break", "monday-mood"]);
  });
});

describe("parseImageResults", () => {
  it("reads every result of a real page, with its picture, the engine's copy, the page and the title, entities decoded", () => {
    const results = parseImageResults(fixture("bing-images-baburao.html"));
    assert.equal(results.length, 12);
    assert.deepEqual(results[0], {
      imageUrl: "https://humornama.com/wp-content/uploads/2020/11/Aurat-Ka-Chakkar-Babu-Bhaiya-meme-template-of-Hera-Pheri-1024x576.jpg",
      thumbUrl: "https://ts2.mm.bing.net/th?id=OIP.wjpZY8FdslWtWbypmc-YbAHaEK&pid=15.1",
      pageUrl: "https://humornama.com/meme-templates/aurat-ka-chakkar-babu-bhaiya-meme-template/",
      title: "Aurat Ka Chakkar Babu Bhaiya - Meme Template",
    });
  });

  it("returns nothing for a changed or broken page instead of throwing", () => {
    assert.deepEqual(parseImageResults("<html>captcha</html>"), []);
    assert.deepEqual(parseImageResults('<a class="iusc" m="{not json"></a>'), []);
    assert.deepEqual(parseImageResults('<a class="iusc" m="{&quot;t&quot;:&quot;no urls&quot;}"></a>'), []);
  });
});

describe("dialogueOf", () => {
  it("keeps the words of the dialogue and drops the site's", () => {
    assert.equal(dialogueOf("Aurat Ka Chakkar Babu Bhaiya - Meme Template"), "Aurat Ka Chakkar Babu Bhaiya");
    assert.equal(dialogueOf("Ye meri expertise nahi hai, I am out - Indian Meme Templates"), "Ye meri expertise nahi hai, I am out");
    assert.equal(dialogueOf("Deewar: mere paas maa hai Blank Template - Imgflip"), "Deewar: mere paas maa hai");
    assert.equal(dialogueOf("25 Din Mein Paisa Double - Meme Template"), "25 Din Mein Paisa Double", "a number that is part of the dialogue stays");
    assert.equal(dialogueOf("Jethalal-meme-templates-07 - The Best of Indian Pop Culture"), "Jethalal", "a file name reads as words");
    assert.equal(dialogueOf("Sholay Best Dialogues And Memes - Indian Meme Templates"), "Sholay Best Dialogues");
  });

  it("is empty for a list of memes or a title with nothing left", () => {
    assert.equal(dialogueOf("20 Funniest Jethalal Meme Templates From TMKOC"), "");
    assert.equal(dialogueOf("Top 35 Mirzapur 2 Memes That You Can't Miss"), "");
    assert.equal(dialogueOf("30 Mirzapur 2 Memes That Describe The Story Of Our Lives"), "");
    assert.equal(dialogueOf("3 Idiots Meme Templates - Movie - Get Meme Templates"), "3 Idiots", "a film's name that starts with a number");
    assert.equal(dialogueOf("Meme Template"), "");
    assert.ok(dialogueOf(`${"Babu bhaiya ".repeat(10)}- Meme Template`).length <= 60);
  });
});

describe("facesFor", () => {
  it("keeps the famous frames of a real page: template sites first, no thumbnails or re-hosts, at most four", () => {
    const faces = facesFor(baburao, parseImageResults(fixture("bing-images-baburao.html")));
    assert.equal(faces.length, FACES_PER_FORMAT);
    assert.ok(faces.every((f) => /^[0-9a-f]{12}$/.test(f.id)));
    assert.equal(faces[0].dialogue, "Aurat Ka Chakkar Babu Bhaiya");
    assert.ok(faces.every((f) => !/ytimg\.com|pinimg\.com/.test(f.imageUrl)), faces.map((f) => f.imageUrl).join("\n"));
    assert.ok(faces.every((f) => f.host === "humornama.com"), faces.map((f) => f.host).join(","));
    assert.deepEqual(facesFor(baburao, parseImageResults(fixture("bing-images-baburao.html"))), faces, "the same page gives the same pictures");
  });

  it("drops crude titles from a real page", () => {
    const results = parseImageResults(fixture("bing-images-kaleen.html"));
    assert.ok(results.some((r) => /bhosd|chutiy|bsdk/i.test(r.title)), "the page has some");
    const faces = facesFor(format("kaleen-bhaiya-calm"), results);
    assert.ok(faces.length > 0);
    assert.ok(faces.every((f) => memeTitleSafe(f.title) && !/bhosd|chutiy|bsdk/i.test(f.title)), faces.map((f) => f.title).join("\n"));
  });

  it("drops pictures off the format, from shops, at unsafe addresses, and repeats", () => {
    const keep = result({});
    const faces = facesFor(baburao, [
      result({ title: "20 Mother's Day quotes" }),
      result({ imageUrl: "https://i.etsystatic.com/hera-pheri-poster.jpg", title: "Hera Pheri poster" }),
      result({ imageUrl: "https://m.media-amazon.com/x.jpg", title: "Babu Bhaiya mug" }),
      result({ imageUrl: "http://humornama.com/plain.jpg" }),
      result({ imageUrl: "https://10.0.0.5/x.jpg" }),
      result({ thumbUrl: "https://localhost/th" }),
      result({ thumbUrl: "https://elsewhere.example/th?id=1", imageUrl: "https://humornama.com/b.jpg" }),
      keep,
      keep,
    ]);
    assert.deepEqual(faces.map((f) => f.imageUrl), [keep.imageUrl]);
  });
});

describe("getMemeFaces (cache)", () => {
  const options = (fetchImpl: typeof fetch, nowMs: number) => ({ fetchImpl, nowMs, spacingMs: 0 });

  it("searches once, serves the cache for a day, then searches again", async () => {
    const net = network(fixture("bing-images-baburao.html"));
    const first = await getMemeFaces("baburao-style", options(net.fetchImpl, 1_000));
    assert.equal(first.live, true);
    assert.equal(first.faces.length, FACES_PER_FORMAT);
    await getMemeFaces("baburao-style", options(net.fetchImpl, 1_000 + FACES_CACHE_TTL_MS - 1));
    assert.equal(net.searches(), 1);
    await getMemeFaces("baburao-style", options(net.fetchImpl, 1_000 + FACES_CACHE_TTL_MS));
    assert.equal(net.searches(), 2);
  });

  it("shares one search between callers, and runs searches for different formats one at a time", async () => {
    const net = network(fixture("bing-images-baburao.html"));
    await Promise.all([getMemeFaces("baburao-style", options(net.fetchImpl, 1)), getMemeFaces("baburao-style", options(net.fetchImpl, 1)), getMemeFaces("double-paisa", options(net.fetchImpl, 1))]);
    assert.equal(net.searches(), 2);
  });

  it("keeps the last good pictures when a search fails, and waits before asking again", async () => {
    const good = network(fixture("bing-images-baburao.html"));
    await getMemeFaces("baburao-style", options(good.fetchImpl, 1));
    const down = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    let calls = 0;
    const counting = (async (...args: Parameters<typeof fetch>) => (calls++, down(...args))) as typeof fetch;
    const stale = await getMemeFaces("baburao-style", options(counting, 1 + FACES_CACHE_TTL_MS));
    assert.equal(stale.faces.length, FACES_PER_FORMAT, "the old pictures still show");
    await getMemeFaces("baburao-style", options(counting, 1 + FACES_CACHE_TTL_MS + FACES_BACKOFF_MS - 1));
    assert.equal(calls, 1, "not asked again during the back-off");
  });

  it("never throws, and makes no request for a format without a famous picture, an unknown one or when switched off", async () => {
    const net = network("");
    assert.deepEqual(await getMemeFaces("monday-mood", options(net.fetchImpl, 1)), { formatId: "monday-mood", faces: [], live: false });
    assert.deepEqual(await getMemeFaces("nope", options(net.fetchImpl, 1)), { formatId: "nope", faces: [], live: false });
    process.env.EDITOR_MEME_FACES_DISABLED = "true";
    assert.deepEqual(await getMemeFaces("baburao-style", options(net.fetchImpl, 1)), { formatId: "baburao-style", faces: [], live: false });
    assert.equal(net.calls.length, 0);
    delete process.env.EDITOR_MEME_FACES_DISABLED;
    const broken = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    assert.deepEqual(await getMemeFaces("baburao-style", options(broken, 1)), { formatId: "baburao-style", faces: [], live: false });
  });
});

describe("downloadMemeFace", () => {
  const face: MemeFace = { id: "0123456789ab", title: "t", dialogue: "d", imageUrl: "https://humornama.com/a.jpg", thumbUrl: "https://ts1.mm.bing.net/th?id=OIP.a&pid=15.1", pageUrl: "https://humornama.com/a/", host: "humornama.com" };

  it("takes the engine's copy at 1080 px when the site does not answer, as a JPEG", async () => {
    const net = network("");
    const img = await downloadMemeFace(face, { fetchImpl: net.fetchImpl });
    assert.deepEqual([img.width, img.height], [1080, 608]);
    assert.equal((await sharp(Buffer.from(img.bytes)).metadata()).format, "jpeg");
    assert.ok(net.calls.some((u) => /mm\.bing\.net\/th\?id=OIP\.a&pid=15\.1&w=1080&rs=1$/.test(u)), net.calls.join("\n"));
  });

  it("prefers the site's own picture, shrunk to 1080 px wide", async () => {
    const fetchImpl = (async (url: string) => (url.includes("humornama") ? new Response(new Uint8Array(await jpeg(2000, 1125, "#0044ff")), { headers: { "content-type": "image/jpeg" } }) : new Response("", { status: 500 }))) as unknown as typeof fetch;
    const img = await downloadMemeFace(face, { fetchImpl });
    assert.deepEqual([img.width, img.height], [1080, 608]);
  });

  it("refuses something that is not a picture, a tiny one or one too big to read", async () => {
    const page = (async () => new Response("<html>", { headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    await assert.rejects(downloadMemeFace(face, { fetchImpl: page }));
    await assert.rejects(downloadMemeFace(face, { fetchImpl: network("", { thumb: () => jpeg(120, 90) }).fetchImpl }));
    const huge = (async () => new Response("x", { headers: { "content-type": "image/jpeg", "content-length": String(MAX_FACE_BYTES + 1) } })) as unknown as typeof fetch;
    await assert.rejects(downloadMemeFace(face, { fetchImpl: huge }));
  });
});

describe("the face routes", () => {
  type Resolve = typeof resolveWorkspaceFromRequest;
  const reader = (workspaceId: string): Resolve => async (_req, options) => {
    if (options?.requireWrite) throw new MemeError("Forbidden: Viewer role cannot modify workspace resources", 403);
    return { workspaceId, userId: null, role: "VIEWER", isDemo: true };
  };
  const member = (workspaceId: string): Resolve => async () => ({ workspaceId, userId: "u", role: "MEMBER", isDemo: false });
  const workspace = async () => (await getRepository()).createWorkspace(`usr_${Math.random()}`, { name: "Sharma Sweets", industry: "restaurant", location: "Delhi, India", description: "Sweet shop", handle: "@sharmasweets", followers: 1000, platforms: ["instagram"], timezone: "Asia/Kolkata" } as never);
  const deps = (resolve: Resolve, fetchImpl: typeof fetch) => ({ enabled: true, resolve, fetchImpl });
  const list = async (resolve: Resolve, fetchImpl: typeof fetch, format = "baburao-style") => handleFacesList(new Request(`http://localhost/api/editor/memes/faces?format=${format}`), deps(resolve, fetchImpl));

  it("lists a format's pictures read-only, with our address for each preview and nothing of the search engine's", async () => {
    const ws = await workspace();
    const net = network(fixture("bing-images-baburao.html"));
    const res = await list(reader(ws.id), net.fetchImpl);
    assert.equal(res.status, 200);
    const { data } = (await res.json()) as { data: { faces: PublicMemeFace[]; live: boolean } };
    assert.equal(data.live, true);
    assert.equal(data.faces.length, FACES_PER_FORMAT);
    assert.match(data.faces[0].image, /^\/api\/editor\/memes\/faces\/image\?format=baburao-style&face=[0-9a-f]{12}$/);
    assert.ok(!JSON.stringify(data).includes("mm.bing.net"), "the browser never gets the engine's address");
    assert.equal((await list(reader(ws.id), net.fetchImpl, "nope")).status, 400);
  });

  it("sends the preview of a picture it found, and nothing for one it did not", async () => {
    const ws = await workspace();
    const net = network(fixture("bing-images-baburao.html"));
    const faces = ((await (await list(reader(ws.id), net.fetchImpl)).json()) as { data: { faces: PublicMemeFace[] } }).data.faces;
    const image = await handleFaceImage(new Request(`http://localhost${faces[0].image}`), deps(reader(ws.id), net.fetchImpl));
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/jpeg");
    assert.ok(net.calls.some((u) => /mm\.bing\.net\/.*&w=360&rs=1$/.test(u)));
    const unknown = await handleFaceImage(new Request("http://localhost/api/editor/memes/faces/image?format=baburao-style&face=000000000000"), deps(reader(ws.id), net.fetchImpl));
    assert.equal(unknown.status, 404);
  });

  it("saves the picked picture as a credited stock picture, with write access only, and a meme can use it", async () => {
    const ws = await workspace();
    const net = network(fixture("bing-images-baburao.html"), { thumb: () => jpeg(1080, 608, "#0000ff") });
    const faces = ((await (await list(member(ws.id), net.fetchImpl)).json()) as { data: { faces: PublicMemeFace[] } }).data.faces;
    const save = (resolve: Resolve, body: unknown) => handleFaceSave(new Request("http://localhost/api/editor/memes/faces", { method: "POST", body: JSON.stringify(body) }), deps(resolve, net.fetchImpl));

    assert.equal((await save(reader(ws.id), { format: "baburao-style", face: faces[0].id })).status, 403, "a viewer cannot save");
    assert.equal((await save(member(ws.id), { format: "baburao-style", face: "000000000000" })).status, 404);
    assert.equal((await save(member(ws.id), { format: "nope", face: faces[0].id })).status, 400);

    const res = await save(member(ws.id), { format: "baburao-style", face: faces[0].id });
    assert.equal(res.status, 201);
    const { data } = (await res.json()) as { data: SavedMemeFace };
    assert.deepEqual([data.asset.source, data.asset.type, data.asset.mimeType], ["stock", "photo", "image/jpeg"]);
    assert.match(data.asset.attribution ?? "", /^Hera Pheri\. Found on humornama\.com: https:\/\/humornama\.com\//);
    assert.ok(data.asset.tags.includes("meme-face") && data.asset.tags.includes("baburao-style") && data.asset.tags.includes("source:humornama.com"));
    assert.equal(data.asset.description, "Famous meme picture: Aurat Ka Chakkar Babu Bhaiya (Hera Pheri)");

    // The saved picture goes under a famous-format caption, as the suggestions add it.
    const added = insertMeme(defaultPlan([{ assetId: "a", kind: "video", durationSec: 6 }]), { templateId: "caption-bar", fields: { caption: "Other shops: full price. Us: Baburao style" }, images: [data.asset.id] }, { kind: "gap", index: 1 });
    assert.ok(added.ok);
    const meme = memePartsOf(added.plan)[0].source;
    assert.deepEqual(meme.images, [data.asset.id]);
    const frame = await drawMemeFrame(ws, meme);
    const { data: px, info } = await sharp(Buffer.from(frame!.bytes)).raw().toBuffer({ resolveWithObject: true });
    const [r, , b] = px.subarray((1000 * info.width + 540) * 3, (1000 * info.width + 540) * 3 + 3);
    assert.ok(b > 150 && r < 100, `the famous picture fills the card under the caption: ${r},${b}`);
  });

  it("is off with the editor", async () => {
    const res = await handleFacesList(new Request("http://localhost/api/editor/memes/faces?format=baburao-style"), { enabled: false, resolve: reader("x"), fetchImpl: network("").fetchImpl });
    assert.equal(res.status, 404);
  });
});
