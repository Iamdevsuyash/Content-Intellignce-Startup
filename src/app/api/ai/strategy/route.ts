import { generateContentStrategy, strategyInputSchema } from "@/lib/ai";
import { parseBody, withAI } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return withAI(req, async (ctx, overrides) => {
    const input = await parseBody(req, strategyInputSchema);
    return generateContentStrategy(ctx, input, overrides);
  });
}
