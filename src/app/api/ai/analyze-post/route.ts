import { z } from "zod";
import { analyzePost } from "@/lib/ai";
import { ApiError, parseBody, withAI } from "@/lib/api";

export const dynamic = "force-dynamic";

const schema = z.object({ postId: z.string().min(1) });

export async function POST(req: Request) {
  return withAI(req, async (ctx, overrides) => {
    const { postId } = await parseBody(req, schema);
    const post = ctx.posts.find((p) => p.id === postId);
    if (!post) throw new ApiError("Post not found", 404);
    return analyzePost(ctx, post, overrides);
  });
}
