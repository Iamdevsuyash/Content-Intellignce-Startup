import { z } from "zod";
import { platformSchema } from "@/lib/ai/schemas";
import { fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { createRng } from "@/lib/demo/rng";
import type { Competitor, ContentCategory, ContentFormat, Platform } from "@/lib/types";

export const dynamic = "force-dynamic";

const addSchema = z.object({
  name: z.string().min(2).max(80),
  handle: z.string().min(2).max(60),
  platform: platformSchema,
  location: z.string().max(80).optional(),
  followers: z.number().int().min(0).max(100_000_000).optional(),
});

export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const repo = await getRepository();
    return ok(await repo.listCompetitors(workspaceId));
  } catch (err) {
    return fail(err);
  }
}

/**
 * Add a competitor. Without platform API access we synthesise a realistic profile from the
 * handle (deterministic per handle) so the comparison charts work immediately.
 */
export async function POST(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const input = await parseBody(req, addSchema);
    const repo = await getRepository();
    const created = await repo.addCompetitor(workspaceId, synthesiseCompetitor(input));
    return ok(created);
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const { id } = await parseBody(req, z.object({ id: z.string().min(1) }));
    const repo = await getRepository();
    await repo.removeCompetitor(workspaceId, id);
    return ok({ id });
  } catch (err) {
    return fail(err);
  }
}

function synthesiseCompetitor(input: z.infer<typeof addSchema>): Omit<Competitor, "id" | "workspaceId" | "addedAt"> {
  const seed = [...input.handle].reduce((s, c) => s + c.charCodeAt(0) * 31, 7);
  const rng = createRng(seed);
  const followers = input.followers ?? rng.int(3000, 40000);
  const growth = rng.float(0.1, 0.5);
  const startF = followers / (1 + growth);
  const followerHistory = Array.from({ length: 26 }, (_, w) => Math.round(startF + (followers - startF) * Math.pow(w / 25, 1.1)));
  const postsPerWeek = Math.round(rng.float(1.5, 7) * 10) / 10;
  const avgEngagementRate = Math.round(rng.float(2, 7) * 10) / 10;
  const reelShare = rng.int(30, 70);
  const formatMix: Record<ContentFormat, number> = { reel: reelShare, carousel: rng.int(8, 25), image: 0, video: rng.int(2, 10), story: 2, text: 0 };
  formatMix.image = Math.max(0, 100 - reelShare - formatMix.carousel - formatMix.video - formatMix.story);
  const categoryMix: Partial<Record<ContentCategory, number>> = { educational: rng.int(15, 35), promotional: rng.int(10, 35), "before-after": rng.int(8, 30), trend: rng.int(5, 20), testimonial: rng.int(5, 15) };
  const topicPool = ["Smile makeovers", "Aligners", "Offers", "Kids dentistry", "Implants", "Whitening", "Root canal", "Braces", "Clinic updates", "Patient stories"];
  const topTopics = rng.shuffle(topicPool).slice(0, 4);
  const titles = ["Smile makeover reveal", "Free consultation this week", "Signs of gum disease you ignore", "Aligner transformation", "Patient shares implant experience", "Satisfying tartar removal", "Braces EMI plans available", "Brushing mistakes 90% of people make"];
  const platform = input.platform as Platform;
  const recentPosts = Array.from({ length: 8 }, (_, k) => {
    const reach = Math.round(followers * rng.float(0.1, 1.2));
    const er = Math.round(rng.float(1, 9) * 10) / 10;
    const eng = Math.round(reach * (er / 100));
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - (k * 3 + rng.int(0, 3)));
    return {
      id: `cpost_${seed}_${k}`,
      title: rng.pick(titles),
      format: (platform === "youtube" ? "video" : rng.chance(reelShare / 100) ? "reel" : rng.chance(0.5) ? "carousel" : "image") as ContentFormat,
      category: rng.pick(Object.keys(categoryMix) as ContentCategory[]),
      platform,
      publishedAt: d.toISOString().slice(0, 10),
      likes: Math.round(eng * 0.78),
      comments: Math.round(eng * 0.08),
      shares: Math.round(eng * 0.14),
      reach,
      engagementRate: er,
    };
  });
  return {
    name: input.name,
    handle: input.handle.startsWith("@") ? input.handle : `@${input.handle}`,
    platform,
    location: input.location ?? "Varanasi",
    followers,
    followerHistory,
    postsPerWeek,
    avgEngagementRate,
    avgReach: Math.round(recentPosts.reduce((s, p) => s + p.reach, 0) / recentPosts.length),
    topTopics,
    formatMix,
    categoryMix,
    trendAdoption: rng.int(20, 90),
    recentPosts,
    color: rng.pick(["#f472b6", "#38bdf8", "#fb923c", "#34d399", "#a78bfa", "#facc15", "#2dd4bf"]),
  };
}
