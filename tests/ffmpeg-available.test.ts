/** Pages offer video from `ffmpegAvailable`, which must not need to run the bundled binary (Vercel ships it only with the render routes). */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { ffmpegAvailable } from "../src/lib/video/ffmpeg";

const saved = { path: process.env.FFMPEG_PATH, no: process.env.FFMPEG_NO_BUNDLED, search: process.env.PATH };
afterEach(() => {
  process.env.PATH = saved.search;
  for (const [key, value] of [["FFMPEG_PATH", saved.path], ["FFMPEG_NO_BUNDLED", saved.no]] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("ffmpegAvailable", () => {
  // Runs first: the probe of `ffmpeg` on PATH is cached per process.
  it("stays off with FFMPEG_NO_BUNDLED=1 and no system ffmpeg to find", async () => {
    delete process.env.FFMPEG_PATH;
    process.env.FFMPEG_NO_BUNDLED = "1";
    process.env.PATH = "/nonexistent";
    assert.equal(await ffmpegAvailable(), false);
  });

  it("says no for a broken FFMPEG_PATH, because the owner chose that binary", async () => {
    process.env.FFMPEG_PATH = "/nonexistent/ffmpeg";
    assert.equal(await ffmpegAvailable(), false);
  });

  it("says yes when the bundled build exists even if it cannot be run from here", async () => {
    delete process.env.FFMPEG_PATH;
    process.env.FFMPEG_NO_BUNDLED = "0";
    assert.equal(await ffmpegAvailable(), true);
  });

});
