/**
 * Encrypts small secrets (a publishing provider's profile key, later OAuth tokens) before they are
 * stored: AES-256-GCM with a random nonce per value, keyed by `SOCIAL_TOKEN_KEY`. A database dump
 * alone does not reveal them. Server only. Rotating the key makes stored secrets unreadable, so
 * they have to be entered again.
 *
 * Format: `v1.<nonce>.<tag>.<ciphertext>`, each base64url.
 */
import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const VERSION = "v1";

/** 32 bytes: the key itself when it is 32 bytes of base64 or 64 hex digits, else a SHA-256 of the passphrase. */
function key(): Buffer {
  const raw = process.env.SOCIAL_TOKEN_KEY?.trim();
  if (!raw) throw new Error("SOCIAL_TOKEN_KEY is not set; it encrypts stored provider secrets (generate one with `openssl rand -base64 32`).");
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, "hex");
  const b64 = Buffer.from(raw, "base64");
  if (b64.length === 32 && b64.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, "")) return b64;
  return createHash("sha256").update(raw).digest();
}

export function encryptSecret(plain: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), nonce);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, nonce.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** Throws when the value was tampered with, or was encrypted with another key. */
export function decryptSecret(sealed: string): string {
  const [version, nonce, tag, body] = sealed.split(".");
  if (version !== VERSION || !nonce || !tag || !body) throw new Error("Unrecognised secret format.");
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(nonce, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("The stored secret could not be decrypted (wrong SOCIAL_TOKEN_KEY, or the value was altered). Enter it again.");
  }
}
