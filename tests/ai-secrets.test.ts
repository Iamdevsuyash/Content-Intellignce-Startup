/**
 * Workspace AI keys: encrypted at rest, bound to their workspace and provider, write-only from the
 * browser, Owner-only to change, and resolved on the server with the precedence
 * browser override (development only, once a workspace key exists) > workspace key > environment.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { describeConfig, overridesFromHeaders, resolveProviderConfig, AI_HEADERS } from "../src/lib/ai/config";
import {
  AISecretError,
  assertCanManageAISecrets,
  clearWorkspaceAISecret,
  describeWorkspaceAISecrets,
  mergeAIOverrides,
  normaliseApiKey,
  resolveAIOverrides,
  saveWorkspaceAISecret,
} from "../src/lib/ai/workspace-secrets";
import { decryptSecret, encryptSecret, secretKeyConfigured } from "../src/lib/crypto/secret-box";
import { StaticRepository } from "../src/lib/data/static-repository";
import type { WorkspaceRole } from "../src/lib/types";

process.env.AI_RATE_LIMITS = "off";

const KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const OTHER_KEY = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
const ENV = ["AI_SECRETS_KEY", "SOCIAL_TOKEN_KEY", "AI_PROVIDER", "AI_MODEL", "AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "AI_ALLOW_BROWSER_KEYS", "AI_BASE_URL", "OPENAI_BASE_URL"];
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
  for (const k of ENV) delete process.env[k];
  process.env.AI_SECRETS_KEY = KEY;
});
afterEach(() => {
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const OWNER = (workspaceId = "ws_a") => ({ workspaceId, role: "OWNER" as WorkspaceRole, userId: "usr_owner" });
const OPENAI_KEY = "sk-live-OPENAI-1234567890abcd";
const GEMINI_KEY = "AIzaGEMINI-secret-9876543210wxyz";

function headers(h: Record<string, string>) {
  return new Headers(h);
}

describe("Secret encryption for AI keys", () => {
  it("round-trips, uses a fresh nonce, and never contains the plaintext", () => {
    const a = encryptSecret(OPENAI_KEY, { purpose: "ai", aad: "ai:ws_a:openai" });
    const b = encryptSecret(OPENAI_KEY, { purpose: "ai", aad: "ai:ws_a:openai" });
    assert.notEqual(a, b);
    assert.ok(!a.includes(OPENAI_KEY));
    assert.equal(decryptSecret(a, { purpose: "ai", aad: "ai:ws_a:openai" }), OPENAI_KEY);
  });

  it("detects a tampered value, a changed nonce or tag, and a truncated value", () => {
    const sealed = encryptSecret(OPENAI_KEY, { purpose: "ai" });
    const [v, nonce, tag, body] = sealed.split(".");
    const flip = (s: string) => (s[0] === "A" ? "B" : "A") + s.slice(1);
    for (const bad of [[v, nonce, tag, flip(body)], [v, flip(nonce), tag, body], [v, nonce, flip(tag), body], [v, nonce, tag, body.slice(0, -4)]]) {
      assert.throws(() => decryptSecret(bad.join("."), { purpose: "ai" }), /could not be decrypted/);
    }
    assert.throws(() => decryptSecret("nonsense", { purpose: "ai" }), /Unrecognised/);
  });

  it("binds a value to its workspace and provider (a copied row will not decrypt)", () => {
    const sealed = encryptSecret(OPENAI_KEY, { purpose: "ai", aad: "ai:ws_a:openai" });
    assert.throws(() => decryptSecret(sealed, { purpose: "ai", aad: "ai:ws_b:openai" }), /could not be decrypted/);
    assert.throws(() => decryptSecret(sealed, { purpose: "ai", aad: "ai:ws_a:gemini" }), /could not be decrypted/);
    assert.throws(() => decryptSecret(sealed, { purpose: "ai" }), /could not be decrypted/);
  });

  it("uses its own key, separate from the publishing key, and refuses the wrong one", () => {
    const sealed = encryptSecret("value-12345", { purpose: "ai" });
    process.env.SOCIAL_TOKEN_KEY = OTHER_KEY;
    assert.equal(decryptSecret(sealed, { purpose: "ai" }), "value-12345", "changing the publishing key does not touch AI keys");
    process.env.AI_SECRETS_KEY = OTHER_KEY;
    assert.throws(() => decryptSecret(sealed, { purpose: "ai" }), /AI_SECRETS_KEY/);
  });

  it("fails closed without AI_SECRETS_KEY, and does not fall back to the publishing key", () => {
    delete process.env.AI_SECRETS_KEY;
    process.env.SOCIAL_TOKEN_KEY = KEY;
    assert.equal(secretKeyConfigured("ai"), false);
    assert.throws(() => encryptSecret("x-1234567", { purpose: "ai" }), /AI_SECRETS_KEY is not set/);
  });
});

describe("Saving and clearing workspace keys", () => {
  it("stores the key encrypted and returns only metadata", async () => {
    const repo = new StaticRepository();
    const result = await saveWorkspaceAISecret(repo, OWNER(), "openai", OPENAI_KEY);
    assert.deepEqual(Object.keys(result).sort(), ["last4", "provider", "updatedAt", "workspaceId"]);
    assert.equal(result.last4, "abcd");
    const [record] = await repo.getAiSecretRecords("ws_a");
    assert.ok(!record.secretEnc.includes(OPENAI_KEY));
    assert.equal(decryptSecret(record.secretEnc, { purpose: "ai", aad: "ai:ws_a:openai" }), OPENAI_KEY);
  });

  it("replaces a key for the same provider instead of adding another", async () => {
    const repo = new StaticRepository();
    await saveWorkspaceAISecret(repo, OWNER(), "openai", OPENAI_KEY);
    await saveWorkspaceAISecret(repo, OWNER(), "openai", "sk-second-key-0000000wxyz");
    const list = await repo.listAiSecrets("ws_a");
    assert.equal(list.length, 1);
    assert.equal(list[0].last4, "wxyz");
  });

  it("refuses to store anything when the server key is missing (fail closed)", async () => {
    delete process.env.AI_SECRETS_KEY;
    const repo = new StaticRepository();
    await assert.rejects(saveWorkspaceAISecret(repo, OWNER(), "openai", OPENAI_KEY), (e: unknown) => e instanceof AISecretError && e.status === 503 && /AI_SECRETS_KEY/.test(e.message));
    assert.deepEqual(await repo.getAiSecretRecords("ws_a"), []);
  });

  it("validates the provider and the key", async () => {
    const repo = new StaticRepository();
    await assert.rejects(saveWorkspaceAISecret(repo, OWNER(), "mock", OPENAI_KEY), /Choose Claude/);
    await assert.rejects(saveWorkspaceAISecret(repo, OWNER(), "openai", "short"), (e: unknown) => e instanceof AISecretError && e.status === 400);
    await assert.rejects(saveWorkspaceAISecret(repo, OWNER(), "openai", "has spaces inside the key value"), /does not look like an API key/);
    assert.equal(normaliseApiKey(" key-one-1234 , key-two-5678 "), "key-one-1234,key-two-5678");
  });

  it("only Owners may set or clear; Members, Viewers and the unauthenticated may not", async () => {
    const repo = new StaticRepository();
    for (const role of ["MEMBER", "VIEWER", null, undefined] as const) {
      const actor = { workspaceId: "ws_a", role };
      await assert.rejects(saveWorkspaceAISecret(repo, actor, "openai", OPENAI_KEY), (e: unknown) => e instanceof AISecretError && e.status === 403);
      await assert.rejects(clearWorkspaceAISecret(repo, actor, "openai"), (e: unknown) => e instanceof AISecretError && e.status === 403);
      assert.throws(() => assertCanManageAISecrets(role), /Only the account owner/);
    }
    assert.deepEqual(await repo.listAiSecrets("ws_a"), []);

    await saveWorkspaceAISecret(repo, OWNER(), "openai", OPENAI_KEY);
    await assert.rejects(clearWorkspaceAISecret(repo, { workspaceId: "ws_a", role: "MEMBER" }, "openai"), /Only the account owner/);
    assert.equal((await repo.listAiSecrets("ws_a")).length, 1, "a rejected clear leaves the key in place");
    await clearWorkspaceAISecret(repo, OWNER(), "openai");
    assert.deepEqual(await repo.listAiSecrets("ws_a"), []);
  });

  it("keeps workspaces apart", async () => {
    const repo = new StaticRepository();
    await saveWorkspaceAISecret(repo, OWNER("ws_a"), "openai", OPENAI_KEY);
    assert.deepEqual(await repo.listAiSecrets("ws_b"), []);
    const o = await resolveAIOverrides(headers({}), "ws_b", repo);
    assert.ok(!o.apiKey);
    assert.equal(o.source, undefined);
  });
});

describe("Precedence: browser override > workspace key > environment", () => {
  it("uses the environment when the workspace has no key (existing behaviour, headers still work)", async () => {
    process.env.GEMINI_API_KEY = "env-gemini-key";
    const repo = new StaticRepository();
    const none = await resolveAIOverrides(headers({}), "ws_a", repo);
    assert.equal(resolveProviderConfig(none).source, "env");
    const withHeader = await resolveAIOverrides(headers({ [AI_HEADERS.provider]: "openai", [AI_HEADERS.apiKey]: "browser-key-123456" }), "ws_a", repo);
    const cfg = resolveProviderConfig(withHeader);
    assert.equal(cfg.apiKey, "browser-key-123456");
    assert.equal(cfg.source, "request");
  });

  it("prefers the workspace key over the environment, including the environment's provider", async () => {
    process.env.ANTHROPIC_API_KEY = "env-anthropic-key";
    process.env.AI_PROVIDER = "anthropic";
    const repo = new StaticRepository();
    await saveWorkspaceAISecret(repo, OWNER(), "openai", OPENAI_KEY);
    const cfg = resolveProviderConfig(await resolveAIOverrides(headers({}), "ws_a", repo));
    assert.equal(cfg.provider, "openai");
    assert.equal(cfg.apiKey, OPENAI_KEY);
    assert.equal(cfg.source, "workspace");
  });

  it("with several keys, auto picks the environment's provider if stored, else the first in order", async () => {
    const repo = new StaticRepository();
    await saveWorkspaceAISecret(repo, OWNER(), "gemini", GEMINI_KEY);
    await saveWorkspaceAISecret(repo, OWNER(), "openai", OPENAI_KEY);
    assert.equal(resolveProviderConfig(await resolveAIOverrides(headers({}), "ws_a", repo)).provider, "openai");
    process.env.AI_PROVIDER = "gemini";
    assert.equal(resolveProviderConfig(await resolveAIOverrides(headers({}), "ws_a", repo)).provider, "gemini");
  });

  it("lets the browser choose among the stored providers and the model, but not the key", async () => {
    const repo = new StaticRepository();
    await saveWorkspaceAISecret(repo, OWNER(), "openai", OPENAI_KEY);
    await saveWorkspaceAISecret(repo, OWNER(), "gemini", GEMINI_KEY);
    const o = await resolveAIOverrides(headers({ [AI_HEADERS.provider]: "gemini", [AI_HEADERS.model]: "gemini-x", [AI_HEADERS.apiKey]: "browser-key-123456" }), "ws_a", repo);
    const cfg = resolveProviderConfig(o);
    assert.equal(cfg.provider, "gemini");
    assert.equal(cfg.model, "gemini-x");
    assert.equal(cfg.apiKey, GEMINI_KEY, "the browser's key is ignored while a workspace key exists");
    assert.equal(cfg.source, "workspace");
  });

  it("ignores a browser base URL for a workspace key, so the key cannot be sent elsewhere", async () => {
    process.env.OPENAI_BASE_URL = "https://gateway.example.test/v1";
    const repo = new StaticRepository();
    await saveWorkspaceAISecret(repo, OWNER(), "openai", OPENAI_KEY);
    const o = await resolveAIOverrides(headers({ [AI_HEADERS.provider]: "openai", [AI_HEADERS.baseUrl]: "https://evil.example.test" }), "ws_a", repo);
    assert.equal(resolveProviderConfig(o).baseUrl, "https://gateway.example.test/v1");
  });

  it("honours the browser key for a workspace key only where the operator allows it (development)", () => {
    const records = [{ workspaceId: "ws_a", provider: "openai" as const, secretEnc: encryptSecret(OPENAI_KEY, { purpose: "ai", aad: "ai:ws_a:openai" }) }];
    const browser = { provider: "openai", apiKey: "browser-key-123456", baseUrl: "https://proxy.example.test" };
    const prod = mergeAIOverrides(browser, records, { allowBrowserKeys: false });
    assert.equal(prod.apiKey, OPENAI_KEY);
    assert.equal(prod.baseUrl, null);
    const dev = mergeAIOverrides(browser, records, { allowBrowserKeys: true });
    assert.equal(dev.apiKey, "browser-key-123456");
    assert.equal(dev.baseUrl, "https://proxy.example.test");
    assert.equal(resolveProviderConfig(dev).source, "request");
  });

  it("keeps the browser's key for a provider the workspace has no key for", () => {
    const records = [{ workspaceId: "ws_a", provider: "openai" as const, secretEnc: encryptSecret(OPENAI_KEY, { purpose: "ai", aad: "ai:ws_a:openai" }) }];
    const o = mergeAIOverrides({ provider: "gemini", apiKey: "browser-gemini-key" }, records, { allowBrowserKeys: false });
    assert.equal(o.apiKey, "browser-gemini-key");
  });

  it("leaves the offline mock choice alone", () => {
    const records = [{ workspaceId: "ws_a", provider: "openai" as const, secretEnc: "unused" }];
    assert.equal(mergeAIOverrides({ provider: "mock" }, records, { allowBrowserKeys: false }).provider, "mock");
  });

  it("cannot be told a key came from the workspace", () => {
    const o = overridesFromHeaders(headers({ "x-sitare-ai-source": "workspace", [AI_HEADERS.provider]: "openai" }));
    assert.equal(o.source, undefined);
    assert.equal(mergeAIOverrides({ provider: "openai", source: "workspace" }, [], { allowBrowserKeys: false }).source, undefined);
  });

  it("fails loudly, not over to another source, when the stored key cannot be read", async () => {
    process.env.OPENAI_API_KEY = "env-openai-key";
    const repo = new StaticRepository();
    await saveWorkspaceAISecret(repo, OWNER(), "openai", OPENAI_KEY);
    process.env.AI_SECRETS_KEY = OTHER_KEY; // rotated
    await assert.rejects(resolveAIOverrides(headers({}), "ws_a", repo), (e: unknown) => e instanceof AISecretError && e.status === 503 && /enter it again/i.test(e.message));
    delete process.env.AI_SECRETS_KEY;
    await assert.rejects(resolveAIOverrides(headers({}), "ws_a", repo), (e: unknown) => e instanceof AISecretError && /AI_SECRETS_KEY/.test(e.message));
  });

  it("refuses a row copied to another workspace", async () => {
    const repo = new StaticRepository();
    await saveWorkspaceAISecret(repo, OWNER("ws_a"), "openai", OPENAI_KEY);
    const [record] = await repo.getAiSecretRecords("ws_a");
    await repo.saveAiSecret("ws_b", { provider: "openai", secretEnc: record.secretEnc, last4: record.last4 });
    await assert.rejects(resolveAIOverrides(headers({}), "ws_b", repo), AISecretError);
  });
});

describe("The key never reaches the browser", () => {
  it("is absent from everything the Settings API returns", async () => {
    const repo = new StaticRepository();
    const saved1 = await saveWorkspaceAISecret(repo, OWNER(), "openai", OPENAI_KEY);
    await saveWorkspaceAISecret(repo, OWNER(), "gemini", GEMINI_KEY);

    const view = await describeWorkspaceAISecrets(repo, "ws_a", "OWNER");
    const config = describeConfig(await resolveAIOverrides(headers({}), "ws_a", repo));
    const everything = JSON.stringify({ saved1, view, config, list: await repo.listAiSecrets("ws_a") });
    for (const secret of [OPENAI_KEY, GEMINI_KEY, OPENAI_KEY.slice(0, 12), GEMINI_KEY.slice(0, 12)]) {
      assert.ok(!everything.includes(secret), `leaked ${secret.slice(0, 6)}…`);
    }
    assert.ok(!everything.includes("secretEnc"));
    assert.deepEqual(view.secrets.map((s) => [s.provider, s.last4]).sort(), [["gemini", "wxyz"], ["openai", "abcd"]]);
    assert.equal(config.source, "workspace");
    assert.equal(config.keyHint, "…abcd", "only the last 4 characters of a workspace key are shown");
    assert.equal(config.hasKey, true);
  });

  it("reports whether a key can be stored and whether the caller may manage it", async () => {
    const repo = new StaticRepository();
    assert.deepEqual(
      (({ canStore, canManage }) => ({ canStore, canManage }))(await describeWorkspaceAISecrets(repo, "ws_a", "MEMBER")),
      { canStore: true, canManage: false },
    );
    delete process.env.AI_SECRETS_KEY;
    assert.equal((await describeWorkspaceAISecrets(repo, "ws_a", "OWNER")).canStore, false);
  });
});
