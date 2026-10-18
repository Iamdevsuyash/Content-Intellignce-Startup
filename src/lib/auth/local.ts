/**
 * Local email/password accounts for development without Supabase.
 *
 * Active only when Supabase Auth is not configured (no NEXT_PUBLIC_SUPABASE_URL) and the app is
 * not a production build — or when LOCAL_AUTH=true is set explicitly. Accounts live in
 * `.data/local-auth.json` (scrypt password hashes); the session is an HMAC-signed, httpOnly
 * cookie. Workspaces still come from the active repository, so with the in-memory dataset they
 * reset on restart and the user is sent to onboarding again.
 */
import "server-only";
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const LOCAL_SESSION_COOKIE = "sitare_local_session";
const SESSION_DAYS = 30;

interface LocalAccount {
  id: string;
  email: string;
  fullName: string | null;
  salt: string;
  hash: string;
  createdAt: string;
}

interface LocalStore {
  secret: string;
  accounts: LocalAccount[];
}

export function localAuthEnabled(): boolean {
  // Accounts live in a local file, so a real deployment with Supabase configured never uses it.
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_SUPABASE_URL) return false;
  if (process.env.LOCAL_AUTH === "true") return true;
  if (process.env.LOCAL_AUTH === "false") return false;
  return !process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NODE_ENV !== "production";
}

function storeFile() {
  // Runtime-only path: keep the build's file tracer from including the whole project.
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.LOCAL_AUTH_FILE ?? ".data/local-auth.json");
}

function load(): LocalStore {
  try {
    return JSON.parse(readFileSync(storeFile(), "utf8")) as LocalStore;
  } catch {
    const fresh: LocalStore = { secret: randomBytes(32).toString("hex"), accounts: [] };
    save(fresh);
    return fresh;
  }
}

function save(store: LocalStore) {
  mkdirSync(path.dirname(storeFile()), { recursive: true });
  writeFileSync(storeFile(), JSON.stringify(store, null, 2), { mode: 0o600 });
}

function secret(store: LocalStore) {
  return process.env.LOCAL_AUTH_SECRET || store.secret;
}

const hashPassword = (password: string, salt: string) => scryptSync(password, salt, 64).toString("hex");
const normaliseEmail = (email: string) => email.trim().toLowerCase();

export type LocalUser = Pick<LocalAccount, "id" | "email" | "fullName">;

export function createLocalAccount(email: string, password: string, fullName: string | null): LocalUser {
  const store = load();
  const e = normaliseEmail(email);
  if (store.accounts.some((a) => a.email === e)) throw new Error("An account with this email already exists. Sign in instead.");
  const salt = randomBytes(16).toString("hex");
  const account: LocalAccount = { id: randomUUID(), email: e, fullName: fullName?.trim() || null, salt, hash: hashPassword(password, salt), createdAt: new Date().toISOString() };
  store.accounts.push(account);
  save(store);
  return { id: account.id, email: account.email, fullName: account.fullName };
}

export function verifyLocalAccount(email: string, password: string): LocalUser | null {
  const account = load().accounts.find((a) => a.email === normaliseEmail(email));
  if (!account) return null;
  const a = Buffer.from(hashPassword(password, account.salt), "hex");
  const b = Buffer.from(account.hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b) ? { id: account.id, email: account.email, fullName: account.fullName } : null;
}

/** Cookie value `userId.expiresMs.signature`. */
export function createSessionToken(userId: string, now = Date.now()): string {
  const store = load();
  const body = `${userId}.${now + SESSION_DAYS * 86_400_000}`;
  return `${body}.${createHmac("sha256", secret(store)).update(body).digest("base64url")}`;
}

export function readSessionToken(token: string | undefined, now = Date.now()): LocalUser | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, expires, sig] = parts;
  const store = load();
  const expected = createHmac("sha256", secret(store)).update(`${userId}.${expires}`).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b) || Number(expires) < now) return null;
  const account = store.accounts.find((x) => x.id === userId);
  return account ? { id: account.id, email: account.email, fullName: account.fullName } : null;
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: process.env.NODE_ENV === "production",
  maxAge: SESSION_DAYS * 86_400,
};
