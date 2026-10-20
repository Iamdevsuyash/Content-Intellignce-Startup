/** The product is shown as NexoraLabsAI everywhere people look: messages in both languages and the app's own pages and components. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { BRAND_NAME } from "../src/lib/brand";
import { en } from "../src/lib/i18n/messages/en";
import { hi } from "../src/lib/i18n/messages/hi";

const OLD_NAMES = /Sitare|सितारे/;

function strings(value: unknown, at = ""): [string, string][] {
  if (typeof value === "string") return [[at, value]];
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => strings(v, at ? `${at}.${k}` : k));
  return [];
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("branding", () => {
  it("is called NexoraLabsAI", () => {
    assert.equal(BRAND_NAME, "NexoraLabsAI");
  });

  it("never shows the old name in English or Hindi messages", () => {
    for (const [name, messages] of [["en", en], ["hi", hi]] as const) {
      const old = strings(messages).filter(([, text]) => OLD_NAMES.test(text));
      assert.deepEqual(old, [], `${name}: ${old.map(([key]) => key).join(", ")}`);
    }
  });

  it("never shows the old name in a page or a component (comments, storage keys and log tags aside)", () => {
    const root = path.join(import.meta.dirname, "..", "src");
    const found = [path.join(root, "app"), path.join(root, "components")]
      .flatMap(files)
      .flatMap((file) =>
        readFileSync(file, "utf8")
          .split("\n")
          .map((line, i) => ({ file, n: i + 1, line }))
          .filter(({ line }) => OLD_NAMES.test(line) && !/^\s*(\/\/|\/\*|\*)/.test(line)),
      )
      .map(({ file, n }) => `${path.relative(root, file)}:${n}`);
    assert.deepEqual(found, []);
  });
});
