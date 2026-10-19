/**
 * Encrypts small secrets (a publishing provider's profile key, a workspace's AI provider key)
 * before they are stored: AES-256-GCM with a random nonce per value. A database dump alone does
 * not reveal them. Server only. Rotating a key makes the secrets sealed with it unreadable, so
 * they have to be entered again.
 *
 * Each kind of secret has its own key variable (`SecretPurpose`), so leaking or rotating one does
 * not affect the other. Callers may bind a value to its place with `aad` (for example
 * `workspaceId:provider`): a sealed value copied to another row then fails to decrypt.
 *
 * Format: `v1.<nonce>.<tag>.<ciphertext>`, each base64url.
 */
import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const VERSION = "v1";

/** Which environment variable holds the key for each kind of secret. */
const KEY_ENV = {
  /** Publishing provider profile keys (`SocialConnection`). */
  social: "SOCIAL_TOKEN_KEY",
  /** Workspace AI provider keys (`WorkspaceAiSecret`). */
  ai: "AI_SECRETS_KEY",
  /** WhatsApp Business access tokens (`WaAccount`). */
  whatsapp: "WHATSAPP_TOKEN_KEY",
} as const;

export type SecretPurpose = keyof typeof KEY_ENV;

export interface SecretBoxOptions {
  /** Which key to use; default `social` (the original use). */
  purpose?: SecretPurpose;
  /** Additional authenticated data: must be identical when decrypting. */
  aad?: string;
}

/** True when the key for this kind of secret is configured (a secret can be saved). */
export function secretKeyConfigured(purpose: SecretPurpose = "social"): boolean {
  return Boolean(process.env[KEY_ENV[purpose]]?.trim());
}

/** 32 bytes: the key itself when it is 32 bytes of base64 or 64 hex digits, else a SHA-256 of the passphrase. */
function key(purpose: SecretPurpose): Buffer {
  const name = KEY_ENV[purpose];
  const raw = process.env[name]?.trim();
  if (!raw) throw new Error(`${name} is not set; it encrypts stored provider secrets (generate one with \`openssl rand -base64 32\`).`);
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, "hex");
  const b64 = Buffer.from(raw, "base64");
  if (b64.length === 32 && b64.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, "")) return b64;
  return createHash("sha256").update(raw).digest();
}

export function encryptSecret(plain: string, opts: SecretBoxOptions = {}): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(opts.purpose ?? "social"), nonce);
  if (opts.aad) cipher.setAAD(Buffer.from(opts.aad, "utf8"));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, nonce.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** Throws when the value was tampered with, moved to another place (`aad`), or was encrypted with another key. */
export function decryptSecret(sealed: string, opts: SecretBoxOptions = {}): string {
  const [version, nonce, tag, body] = sealed.split(".");
  if (version !== VERSION || !nonce || !tag || !body) throw new Error("Unrecognised secret format.");
  const purpose = opts.purpose ?? "social";
  const k = key(purpose); // a missing key is its own, clearer error
  try {
    const decipher = createDecipheriv("aes-256-gcm", k, Buffer.from(nonce, "base64url"));
    if (opts.aad) decipher.setAAD(Buffer.from(opts.aad, "utf8"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new Error(`The stored secret could not be decrypted (wrong ${KEY_ENV[purpose]}, or the value was altered). Enter it again.`);
  }
}

/**
 * Short-lived signed values (OAuth `state`): `<payload>.<hmac>`, the HMAC keyed by a key derived
 * from `SOCIAL_TOKEN_KEY` for this purpose only. Tamper-evident, not secret: the payload is readable.
 */
function signingKey(): Buffer {
  return createHmac("sha256", key("social")).update("sitare:signed-payload:v1").digest();
}

export function signPayload(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${createHmac("sha256", signingKey()).update(body).digest("base64url")}`;
}

/** The payload, or null when the signature does not match (altered, or signed with another key). */
export function verifyPayload<T = Record<string, unknown>>(signed: string): T | null {
  const [body, mac] = signed.split(".");
  if (!body || !mac) return null;
  const expected = createHmac("sha256", signingKey()).update(body).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}
