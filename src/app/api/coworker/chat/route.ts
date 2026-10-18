import { parseBody, withAI, requireFeature } from "@/lib/api";
import { coworkerChatSchema } from "@/lib/coworker/schemas";
import { coworkerChat } from "@/lib/coworker/service";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return withAI(req, async (ctx, overrides) => {
    await requireFeature(ctx.workspace.id, "coworker");
    const body = await parseBody(req, coworkerChatSchema);
    const r = await coworkerChat(ctx, body, overrides);
    return { data: { reply: r.data, sources: r.sources }, meta: r.meta };
  });
}
