/**
 * Per-workspace AI provider keys, kept on the server.
 *
 * Owners paste a key in Settings; it is encrypted at rest (`src/lib/crypto/secret-box.ts`, key in
 * `AI_SECRETS_KEY`), bound to its workspace and provider, and never sent back to the browser: the
 * UI only learns that a key is set and its last four characters. Members and the generation
 * pipeline use it without ever seeing it: `resolveAIOverrides` turns it into the same
 * `AIRequestOverrides` the rest of the AI layer already takes, so providers stay behind the
 * abstraction and the frontend never calls a provider.
 *
 * Precedence for one request:
 *   1. the browser's `x-sitare-ai-*` headers, but only when the workspace has no key for the
 *      provider in use, or the server is in development (`allowBrowserKeys`);
 *   2. the workspace's key;
 *   3. the server environment (`ANTHROPIC_API_KEY`, ...), which `resolveProviderConfig` applies.
 *
 * Server only.
 */
import "server-only";
import { decryptSecret, encryptSecret, secretKeyConfigured } from "@/lib/crypto/secret-box";
import { getRepository } from "@/lib/data";
import type { Repository } from "@/lib/data/repository";
import type { WorkspaceAiSecret, WorkspaceAiSecretRecord, WorkspaceRole } from "@/lib/types";
import { overridesFromHeaders, type AIRequestOverrides } from "./config";

export type AISecretProvider = WorkspaceAiSecret["provider"];

/** Providers a workspace can store a key for, in the order `auto` prefers them. */
export const AI_SECRET_PROVIDERS: readonly AISecretProvider[] = ["anthropic", "openai", "gemini"];

/** An error the API layer turns into an HTTP response (kept apart from `lib/api` so this stays testable). */
export class AISecretError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export function isAISecretProvider(value: unknown): value is AISecretProvider {
  return typeof value === "string" && (AI_SECRET_PROVIDERS as readonly string[]).includes(value);
}

/** Only an Owner sets or clears the workspace's keys; Members only use them. */
export function assertCanManageAISecrets(role: WorkspaceRole | null | undefined): void {
  if (role !== "OWNER") throw new AISecretError("Only the account owner can change the workspace's AI keys.", 403);
}

/** Binds a sealed key to its row: a value copied to another workspace or provider will not decrypt. */
function aadFor(workspaceId: string, provider: string) {
  return `ai:${workspaceId}:${provider}`;
}

/** Trims, splits a comma-separated pool and sanity-checks it. Returns the normalised pool string. */
export function normaliseApiKey(raw: string): string {
  const keys = raw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  if (!keys.length) throw new AISecretError("Enter an API key.", 400);
  if (keys.length > 10) throw new AISecretError("At most 10 keys can be stored in a rotation.", 400);
  for (const k of keys) {
    if (k.length < 8 || k.length > 400 || /[\s\u0000-\u001f]/.test(k)) throw new AISecretError("That does not look like an API key.", 400);
  }
  return keys.join(",");
}

export interface SecretActor {
  workspaceId: string;
  role: WorkspaceRole | null | undefined;
  userId?: string | null;
}

/** Owners only. Fails closed: without `AI_SECRETS_KEY` nothing is stored. Returns metadata only. */
export async function saveWorkspaceAISecret(repo: Pick<Repository, "saveAiSecret">, actor: SecretActor, provider: string, apiKey: string): Promise<WorkspaceAiSecret> {
  assertCanManageAISecrets(actor.role);
  if (!isAISecretProvider(provider)) throw new AISecretError("Choose Claude, OpenAI or Gemini.", 400);
  const pool = normaliseApiKey(apiKey);
  if (!secretKeyConfigured("ai")) {
    throw new AISecretError("Storing AI keys is not set up on this server: set AI_SECRETS_KEY (openssl rand -base64 32).", 503);
  }
  const secretEnc = encryptSecret(pool, { purpose: "ai", aad: aadFor(actor.workspaceId, provider) });
  return repo.saveAiSecret(actor.workspaceId, { provider, secretEnc, last4: pool.slice(-4), updatedById: actor.userId ?? null });
}

/** Owners only. */
export async function clearWorkspaceAISecret(repo: Pick<Repository, "deleteAiSecret">, actor: SecretActor, provider: string): Promise<void> {
  assertCanManageAISecrets(actor.role);
  if (!isAISecretProvider(provider)) throw new AISecretError("Choose Claude, OpenAI or Gemini.", 400);
  await repo.deleteAiSecret(actor.workspaceId, provider);
}

/** Browsers may use their own keys in development, or when the operator opts in; never by default in production. */
export function allowBrowserKeys(): boolean {
  return process.env.NODE_ENV === "development" || process.env.AI_ALLOW_BROWSER_KEYS === "true";
}

function clean(v: string | null | undefined) {
  return v?.trim() || "";
}

/**
 * Pure merge of the browser's overrides with a workspace's stored keys (see the precedence above).
 * `decrypt` is called only for the key that is actually used. Throws `AISecretError` when that key
 * cannot be read (wrong or missing `AI_SECRETS_KEY`, altered value): it does not quietly fall
 * through to another source, so a broken secret is noticed instead of spending someone else's key.
 */
export function mergeAIOverrides(
  fromBrowser: AIRequestOverrides,
  records: readonly Pick<WorkspaceAiSecretRecord, "workspaceId" | "provider" | "secretEnc">[],
  opts: { allowBrowserKeys: boolean; envProvider?: string | null; decrypt?: (sealed: string, aad: string) => string },
): AIRequestOverrides {
  // `source` is server-decided; never trust one that came from outside.
  const browser: AIRequestOverrides = { ...fromBrowser, source: undefined };
  if (!records.length) return browser;
  const decrypt = opts.decrypt ?? ((sealed: string, aad: string) => decryptSecret(sealed, { purpose: "ai", aad }));
  const stored = new Set(records.map((r) => r.provider));

  const asked = clean(browser.provider);
  if (asked === "mock") return browser; // offline mock spends nothing
  let provider: AISecretProvider | undefined;
  if (isAISecretProvider(asked)) provider = asked;
  else if (!asked) {
    // "auto": the workspace's key wins over the environment's provider.
    const env = clean(opts.envProvider);
    provider = isAISecretProvider(env) && stored.has(env) ? env : AI_SECRET_PROVIDERS.find((p) => stored.has(p));
  }
  const record = provider ? records.find((r) => r.provider === provider) : undefined;
  if (!provider || !record) return browser; // no stored key for what was asked for: unchanged behaviour

  // A key in the browser's headers only counts where the operator allows it.
  if (clean(browser.apiKey) && opts.allowBrowserKeys) return { ...browser, provider };

  let apiKey: string;
  try {
    apiKey = decrypt(record.secretEnc, aadFor(record.workspaceId, record.provider));
  } catch (err) {
    throw new AISecretError(err instanceof Error ? err.message : "The workspace's AI key could not be read. The owner needs to enter it again.", 503);
  }
  return {
    provider,
    model: browser.model,
    apiKey,
    // The stored key only ever goes to the provider's own endpoint (or the operator's configured gateway): a
    // base URL from request headers could send it anywhere.
    baseUrl: null,
    source: "workspace",
  };
}

/**
 * The overrides for one request in a workspace: loads the workspace's keys and merges them with
 * the browser's headers. Call it in the route (before `after()`), then pass the result down
 * unchanged; the AI layer never needs the workspace or the repository.
 */
export async function resolveAIOverrides(headers: Headers, workspaceId: string, repo?: Pick<Repository, "getAiSecretRecords">): Promise<AIRequestOverrides> {
  const fromBrowser = overridesFromHeaders(headers);
  const records = await (repo ?? (await getRepository())).getAiSecretRecords(workspaceId);
  return mergeAIOverrides(fromBrowser, records, { allowBrowserKeys: allowBrowserKeys(), envProvider: process.env.AI_PROVIDER });
}

/** What the Settings page may show: which providers have a key (never the key), and whether storing one is possible. */
export async function describeWorkspaceAISecrets(repo: Pick<Repository, "listAiSecrets">, workspaceId: string, role: WorkspaceRole | null | undefined) {
  const secrets = await repo.listAiSecrets(workspaceId);
  return {
    secrets: secrets.map((s) => ({ provider: s.provider, last4: s.last4, updatedAt: s.updatedAt })),
    /** False when `AI_SECRETS_KEY` is missing: the form is disabled instead of failing on save. */
    canStore: secretKeyConfigured("ai"),
    canManage: role === "OWNER",
    /** True when headers from the browser can still override the workspace's key (development). */
    browserKeysAllowed: allowBrowserKeys(),
  };
}
