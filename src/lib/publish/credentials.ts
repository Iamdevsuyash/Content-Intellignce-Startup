/**
 * What a workspace's direct-publishing connection holds: the OAuth tokens for Instagram and/or
 * YouTube, as one JSON document. It is encrypted (`secret-box`) into `SocialConnection.secretEnc`
 * and decrypted only on the server, per call; the browser never sees it. Pure: no I/O.
 */
import { z } from "zod";
import { PublishProviderError, type PublishProviderName } from "./types";

const instagramSchema = z.object({
  /** Long-lived Instagram user access token (about 60 days; refreshed before it lapses). */
  accessToken: z.string().min(1),
  expiresAt: z.string(),
  /** The professional account's id: what content is published to. */
  igUserId: z.string().min(1),
  username: z.string().optional(),
});

const youtubeSchema = z.object({
  /** Long-lived; Google issues it once, on the first consent (`access_type=offline`). */
  refreshToken: z.string().min(1),
  /** Short-lived (about an hour); refreshed when missing or about to lapse. */
  accessToken: z.string().optional(),
  expiresAt: z.string().optional(),
  channelId: z.string().optional(),
  channelTitle: z.string().optional(),
});

const credentialsSchema = z.object({ instagram: instagramSchema.optional(), youtube: youtubeSchema.optional() });

export type InstagramCredentials = z.infer<typeof instagramSchema>;
export type YouTubeCredentials = z.infer<typeof youtubeSchema>;
export type DirectCredentials = z.infer<typeof credentialsSchema>;
export type DirectPlatform = keyof DirectCredentials;

/** Parses a decrypted connection secret; an empty or foreign one means nothing is connected. */
export function parseCredentials(secret: string | undefined, provider: PublishProviderName): DirectCredentials {
  if (!secret) return {};
  let json: unknown;
  try {
    json = JSON.parse(secret);
  } catch {
    throw new PublishProviderError("The stored connection is not an OAuth connection. Connect the account again in Settings.", provider);
  }
  const parsed = credentialsSchema.safeParse(json);
  if (!parsed.success) throw new PublishProviderError("The stored connection is damaged. Connect the account again in Settings.", provider);
  return parsed.data;
}

export const serializeCredentials = (c: DirectCredentials): string => JSON.stringify(c);

/** Sets or (with `null`) removes one platform's tokens, keeping the other's. */
export function withPlatform<P extends DirectPlatform>(current: DirectCredentials, platform: P, value: DirectCredentials[P] | null): DirectCredentials {
  const next: DirectCredentials = { ...current };
  if (value) next[platform] = value as never;
  else delete next[platform];
  return next;
}

/** A line for Settings: who is connected. Never contains a token. */
export function connectionLabel(c: DirectCredentials): string {
  return [c.instagram && `Instagram${c.instagram.username ? ` @${c.instagram.username}` : ""}`, c.youtube && `YouTube${c.youtube.channelTitle ? ` ${c.youtube.channelTitle}` : ""}`].filter(Boolean).join(" · ");
}

/** True once `iso` is within `marginMs` of now (or unparseable). */
export function expiresWithin(iso: string | undefined, marginMs: number, now = Date.now()): boolean {
  const at = iso ? new Date(iso).getTime() : NaN;
  return !Number.isFinite(at) || at - now < marginMs;
}
