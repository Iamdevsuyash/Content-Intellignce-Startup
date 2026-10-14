/**
 * Connecting an account to a direct publishing provider: the authorize URL (with a signed,
 * short-lived `state` bound to the workspace and the signed-in user, which is what makes the
 * callback safe against forged requests), the code exchange, and storing the tokens encrypted.
 * Server only. The routes under `/api/social/oauth/[platform]` are thin wrappers around this.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret, signPayload, verifyPayload } from "@/lib/crypto/secret-box";
import { getRepository } from "@/lib/data";
import { connectionLabel, parseCredentials, serializeCredentials, withPlatform, type DirectCredentials, type DirectPlatform } from "./credentials";
import { buildInstagramAuthorizeUrl, exchangeInstagramCode } from "./providers/meta";
import { buildYouTubeAuthorizeUrl, exchangeYouTubeCode } from "./providers/youtube";
import { PublishProviderError, type ResolvedPublishConfig } from "./types";

const STATE_TTL_MS = 10 * 60_000;

export const OAUTH_PLATFORMS: readonly DirectPlatform[] = ["instagram", "youtube"];
export const isOAuthPlatform = (v: string): v is DirectPlatform => (OAUTH_PLATFORMS as readonly string[]).includes(v);

/** Which platforms this server can connect, from the provider chosen and the app credentials set. */
export function availableOAuthPlatforms(cfg: ResolvedPublishConfig | null): DirectPlatform[] {
  if (!cfg) return [];
  return [...(cfg.meta ? (["instagram"] as const) : []), ...(cfg.google ? (["youtube"] as const) : [])];
}

/** The URL the platform sends the owner back to. It must be registered, exactly, in the platform's app settings. */
export function redirectUriFor(platform: DirectPlatform, baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/api/social/oauth/${platform}/callback`;
}

interface StatePayload {
  w: string;
  u: string | null;
  p: DirectPlatform;
  n: string;
  exp: number;
}

export function createState(workspaceId: string, userId: string | null, platform: DirectPlatform, now = Date.now()): string {
  return signPayload({ w: workspaceId, u: userId, p: platform, n: randomBytes(8).toString("hex"), exp: now + STATE_TTL_MS } satisfies StatePayload);
}

/** True only for an untampered, unexpired state made for this very workspace, user and platform. */
export function checkState(state: string | null, workspaceId: string, userId: string | null, platform: DirectPlatform, now = Date.now()): boolean {
  if (!state) return false;
  const s = verifyPayload<StatePayload>(state);
  return Boolean(s && s.w === workspaceId && s.u === userId && s.p === platform && typeof s.exp === "number" && s.exp > now);
}

function requireApp(platform: DirectPlatform, cfg: ResolvedPublishConfig) {
  if (platform === "instagram" && cfg.meta) return;
  if (platform === "youtube" && cfg.google) return;
  throw new PublishProviderError(`${platform === "instagram" ? "Instagram" : "YouTube"} publishing is not set up on this server.`, cfg.provider);
}

export function buildAuthorizeUrl(platform: DirectPlatform, cfg: ResolvedPublishConfig, baseUrl: string, state: string): string {
  requireApp(platform, cfg);
  const redirect = redirectUriFor(platform, baseUrl);
  return platform === "instagram" ? buildInstagramAuthorizeUrl(cfg.meta!, redirect, state) : buildYouTubeAuthorizeUrl(cfg.google!, redirect, state);
}

/** Exchanges the code and stores the tokens (encrypted) in the workspace's connection, keeping its other platform. */
export async function completeConnection(workspaceId: string, platform: DirectPlatform, cfg: ResolvedPublishConfig, baseUrl: string, code: string): Promise<{ label: string }> {
  requireApp(platform, cfg);
  const redirect = redirectUriFor(platform, baseUrl);
  const repo = await getRepository();
  const existing = await repo.getSocialConnection(workspaceId, cfg.provider);
  let current: DirectCredentials = {};
  try {
    if (existing) current = parseCredentials(decryptSecret(existing.secretEnc), cfg.provider);
  } catch {
    // An unreadable old connection (the key changed, or it was an Ayrshare profile key) is replaced.
  }
  const next = platform === "instagram" ? withPlatform(current, "instagram", await exchangeInstagramCode(cfg.meta!, redirect, code)) : withPlatform(current, "youtube", await exchangeYouTubeCode(cfg.google!, redirect, code));
  const label = connectionLabel(next);
  await repo.saveSocialConnection(workspaceId, { provider: cfg.provider, label, secretEnc: encryptSecret(serializeCredentials(next)) });
  return { label };
}

/** Which platforms the workspace has connected. Never includes a token. */
export async function connectedPlatforms(workspaceId: string, provider: string): Promise<DirectPlatform[]> {
  const connection = await (await getRepository()).getSocialConnection(workspaceId, provider);
  if (!connection) return [];
  try {
    const c = parseCredentials(decryptSecret(connection.secretEnc), "direct");
    return OAUTH_PLATFORMS.filter((p) => Boolean(c[p]));
  } catch {
    return [];
  }
}

/** Forgets one platform's tokens (the whole connection when it was the last). */
export async function disconnectPlatform(workspaceId: string, provider: string, platform: DirectPlatform): Promise<void> {
  const repo = await getRepository();
  const connection = await repo.getSocialConnection(workspaceId, provider);
  if (!connection) return;
  const next = withPlatform(parseCredentials(decryptSecret(connection.secretEnc), "direct"), platform, null);
  if (!next.instagram && !next.youtube) await repo.deleteSocialConnection(workspaceId, provider);
  else await repo.saveSocialConnection(workspaceId, { provider, label: connectionLabel(next), secretEnc: encryptSecret(serializeCredentials(next)) });
}
