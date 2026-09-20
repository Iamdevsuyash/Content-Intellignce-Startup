import { z } from "zod";
import { discoverTrends } from "@/lib/ai";
import { parseBody, withAI } from "@/lib/api";

export const dynamic = "force-dynamic";

const schema = z.object({ trendIds: z.array(z.string()).max(12).optional() });

export async function POST(req: Request) {
  return withAI(req, async (ctx, overrides) => {
    const { trendIds } = await parseBody(req, schema);
    return discoverTrends(ctx, trendIds, overrides);
  });
}
