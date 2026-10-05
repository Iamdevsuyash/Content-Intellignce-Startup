import { predictInputSchema, predictPerformance } from "@/lib/ai";
import { parseBody, withAI, requireFeature } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return withAI(req, async (ctx, overrides) => {
    await requireFeature(ctx.workspace.id, "predict");
    const input = await parseBody(req, predictInputSchema);
    return predictPerformance(ctx, input, overrides);
  });
}
