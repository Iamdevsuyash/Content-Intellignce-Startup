import { chatInputSchema, strategistChat } from "@/lib/ai";
import { parseBody, withAI } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return withAI(req, async (ctx, overrides) => {
    const input = await parseBody(req, chatInputSchema);
    return strategistChat(ctx, input, overrides);
  });
}
