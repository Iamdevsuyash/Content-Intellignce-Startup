/** Time-limit speed-ups for videos: env parsing, and that image posts are never affected. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_IMAGE_ATTEMPTS, SCENE_CONCURRENCY, sceneSettings } from "../src/lib/pipeline/stages/image-generation";

describe("sceneSettings", () => {
  it("keeps the defaults when nothing is set", () => {
    assert.deepEqual(sceneSettings(6, {}), { concurrency: SCENE_CONCURRENCY, attempts: MAX_IMAGE_ATTEMPTS });
  });

  it("applies the video settings to videos only", () => {
    const env = { VIDEO_SCENE_CONCURRENCY: "6", VIDEO_IMAGE_ATTEMPTS: "1" };
    assert.deepEqual(sceneSettings(6, env), { concurrency: 6, attempts: 1 });
    assert.deepEqual(sceneSettings(1, env), { concurrency: SCENE_CONCURRENCY, attempts: MAX_IMAGE_ATTEMPTS });
  });

  it("ignores bad values and never allows more attempts than the maximum", () => {
    assert.deepEqual(sceneSettings(6, { VIDEO_SCENE_CONCURRENCY: "lots", VIDEO_IMAGE_ATTEMPTS: "0" }), { concurrency: SCENE_CONCURRENCY, attempts: MAX_IMAGE_ATTEMPTS });
    assert.equal(sceneSettings(6, { VIDEO_IMAGE_ATTEMPTS: "99" }).attempts, MAX_IMAGE_ATTEMPTS);
  });
});
