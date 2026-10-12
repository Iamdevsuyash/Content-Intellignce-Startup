/**
 * Publishing a finished post or video: checks it can go out, records a `Publication`, hands it to
 * the publishing provider, and keeps what came back. Server only.
 *
 * Reads the words from the generation's script and the file from its output asset; it never looks
 * inside the pipeline's other stages. A publication that fails is kept with the reason, and
 * publishing again is a new attempt, never a duplicate of one that went out.
 */
import "server-only";
import { createHash } from "node:crypto";
import { decryptSecret } from "@/lib/crypto/secret-box";
import { getRepository } from "@/lib/data";
import { errorMessage } from "@/lib/errors";
import { postScriptSchema } from "@/lib/pipeline/schemas";
import { inferCategory } from "@/lib/scoring/performance-score";
import { getStorage } from "@/lib/storage";
import type { Platform, Publication } from "@/lib/types";
import { publishPost, resolvePublishConfig, type PublishAccount } from "./index";

/** Scheduled posts must be at least this far ahead, and no further than a year. */
const MIN_LEAD_MS = 5 * 60_000;
const MAX_LEAD_MS = 365 * 24 * 3600_000;

/** A request the business has to change (not a server fault). `status` is the HTTP code to answer with. */
export class PublishRequestError extends Error {
  constructor(
    message: string,
    readonly status = 422,
  ) {
    super(message);
    this.name = "PublishRequestError";
  }
}

export interface StartPublication {
  generationId: string;
  platform: Platform;
  /** ISO time in the future; absent = now. */
  scheduledFor?: string;
}

/** Validates the request and records a queued publication; `runPublication` then carries it out. */
export async function startPublication(workspaceId: string, input: StartPublication): Promise<Publication> {
  const cfg = resolvePublishConfig();
  if (!cfg) throw new PublishRequestError("Publishing is not set up. Ask the account owner to connect a publishing provider.", 503);

  const repo = await getRepository();
  const workspace = await repo.getWorkspace(workspaceId);
  if (!workspace) throw new PublishRequestError("Workspace not found", 404);
  if (!workspace.platforms.includes(input.platform)) throw new PublishRequestError(`${input.platform} is not one of this business's platforms.`);

  const generation = await repo.getGeneration(workspaceId, input.generationId);
  if (!generation) throw new PublishRequestError("That post was not found.", 404);
  if (generation.status !== "completed" || !generation.outputAssetId) throw new PublishRequestError("That post is not finished yet.", 409);
  const asset = await repo.getAsset(workspaceId, generation.outputAssetId);
  if (!asset) throw new PublishRequestError("The post's file no longer exists. Make it again.", 409);

  const script = postScriptSchema.safeParse(generation.stages.script?.output);
  if (!script.success) throw new PublishRequestError("That post has no caption to publish.", 409);

  let scheduledFor: string | undefined;
  if (input.scheduledFor) {
    const at = new Date(input.scheduledFor).getTime();
    if (!Number.isFinite(at) || at < Date.now() + MIN_LEAD_MS) throw new PublishRequestError("Choose a time at least 5 minutes from now.");
    if (at > Date.now() + MAX_LEAD_MS) throw new PublishRequestError("Posts can be scheduled up to a year ahead.");
    scheduledFor = new Date(at).toISOString();
  }

  // A post that is queued, going out, scheduled or live is not published again; a failed one can be retried.
  const earlier = await repo.listPublications(workspaceId, { generationId: input.generationId });
  const active = earlier.find((p) => p.platform === input.platform && p.status !== "failed");
  if (active) throw new PublishRequestError(`This post is already ${active.status === "published" ? "published" : active.status} on ${input.platform}.`, 409);

  const { caption, hashtags } = script.data;
  return repo.createPublication(workspaceId, {
    generationId: input.generationId,
    assetId: asset.id,
    platform: input.platform,
    provider: cfg.provider,
    caption,
    hashtags,
    scheduledFor: scheduledFor ?? null,
  });
}

/** The text that is posted: the caption, then the hashtags. */
export function fullCaption(caption: string, hashtags: string[]): string {
  return [caption.trim(), hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ")].filter(Boolean).join("\n\n");
}

/** The workspace's own provider credentials, if it has any. */
async function accountFor(workspaceId: string, provider: string): Promise<PublishAccount> {
  const connection = await (await getRepository()).getSocialConnection(workspaceId, provider);
  return connection ? { profileKey: decryptSecret(connection.secretEnc) } : {};
}

/** Carries a queued (or failed) publication out. Never throws: the outcome is on the publication. */
export async function runPublication(workspaceId: string, publicationId: string): Promise<Publication | null> {
  const repo = await getRepository();
  const pub = await repo.getPublication(workspaceId, publicationId);
  if (!pub || (pub.status !== "queued" && pub.status !== "failed")) return pub;
  const cfg = resolvePublishConfig();
  await repo.updatePublication(workspaceId, pub.id, { status: "running", attempts: pub.attempts + 1, error: null });

  try {
    if (!cfg) throw new Error("Publishing is not set up.");
    const asset = await repo.getAsset(workspaceId, pub.assetId);
    if (!asset) throw new Error("The post's file no longer exists. Make it again.");
    const isVideo = asset.mimeType.startsWith("video/");

    // The platform downloads the file itself, so it needs a public link that outlives the wait for a scheduled post.
    let mediaUrl = `mock://asset/${asset.id}`;
    if (cfg.provider !== "mock") {
      const ttl = Math.min(14 * 24 * 3600, Math.max(3600, Math.ceil(((pub.scheduledFor ? new Date(pub.scheduledFor).getTime() : Date.now()) - Date.now()) / 1000) + 2 * 3600));
      const url = await (await getStorage()).signedUrl(asset.storagePath, ttl);
      if (!url) throw new Error("Publishing needs files in Supabase storage so the platform can download them (STORAGE_DRIVER=supabase).");
      mediaUrl = url;
    }
    const workspace = await repo.getWorkspace(workspaceId);
    const result = await publishPost(
      {
        platform: pub.platform,
        caption: fullCaption(pub.caption, pub.hashtags),
        mediaUrl,
        isVideo,
        title: pub.caption.split(/[.!?\n]/)[0],
        scheduledFor: pub.scheduledFor ?? undefined,
        // Stable per publication and attempt count: a retry after a dropped connection cannot post twice.
        idempotencyKey: createHash("sha256").update(`${pub.id}:${pub.attempts}`).digest("hex").slice(0, 32),
      },
      await accountFor(workspaceId, cfg.provider),
      cfg,
    );

    const publishedAt = result.status === "published" ? new Date().toISOString() : null;
    const updated = await repo.updatePublication(workspaceId, pub.id, { status: result.status, externalId: result.externalId, permalink: result.permalink, publishedAt, error: null });
    if (result.status === "published") {
      // The post exists from now on: numbers are filled in by the insights sync, tied back to what made it.
      await repo.upsertPublishedPost(workspaceId, {
        externalId: result.externalId,
        generationId: pub.generationId,
        title: pub.caption.split(/[.!?\n]/)[0].slice(0, 120) || "Post",
        caption: pub.caption,
        platform: pub.platform,
        format: isVideo ? "reel" : "image",
        category: inferCategory(pub.caption),
        thumbnailColor: workspace?.brand.colors[0] ?? "#6d5dfc",
        thumbnailEmoji: "✨",
        hashtags: pub.hashtags,
        publishedAt: publishedAt!,
        hour: hourIn(workspace?.timezone, new Date(publishedAt!)),
        reach: 0,
        impressions: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        engagementRate: 0,
        performanceScore: 0,
        hookStrength: 50,
        metricsUpdatedAt: null,
      });
    }
    return updated;
  } catch (err) {
    return repo.updatePublication(workspaceId, pub.id, { status: "failed", error: errorMessage(err).slice(0, 500) });
  }
}

/** Local hour (0–23) at `date` in an IANA time zone; UTC when the zone is unknown. */
export function hourIn(timeZone: string | undefined, date: Date): number {
  try {
    return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: timeZone || "UTC" }).format(date)) % 24;
  } catch {
    return date.getUTCHours();
  }
}
