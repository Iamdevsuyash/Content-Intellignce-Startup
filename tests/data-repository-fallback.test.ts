/** getRepository: an unreachable database falls back to demo data only in development, never in production. */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { getRepository } from "../src/lib/data";

const g = globalThis as unknown as { __sitareRepo?: unknown; __sitarePrismaFailed?: boolean; __sitarePrisma?: unknown };
const env = process.env as Record<string, string | undefined>;
const saved = { NODE_ENV: env.NODE_ENV, DATABASE_URL: env.DATABASE_URL, SITARE_FORCE_STATIC: env.SITARE_FORCE_STATIC };

function reset() {
  g.__sitareRepo = undefined;
  g.__sitarePrismaFailed = undefined;
  g.__sitarePrisma = undefined;
}

afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  reset();
});

describe("getRepository with an unreachable database", () => {
  it("fails the request in production instead of serving demo data, and retries on the next call", async () => {
    reset();
    env.NODE_ENV = "production";
    env.DATABASE_URL = "postgresql://u:p@127.0.0.1:1/none";
    delete env.SITARE_FORCE_STATIC;
    await assert.rejects(getRepository(), /database is unavailable/);
    assert.equal(g.__sitareRepo, undefined, "nothing cached");
    assert.notEqual(g.__sitarePrismaFailed, true, "the next request tries the database again");
    await assert.rejects(getRepository(), /database is unavailable/);
  });

  it("falls back to the in-memory dataset in development", async () => {
    reset();
    env.NODE_ENV = "development";
    env.DATABASE_URL = "postgresql://u:p@127.0.0.1:1/none";
    delete env.SITARE_FORCE_STATIC;
    assert.equal((await getRepository()).kind, "static");
  });
});
