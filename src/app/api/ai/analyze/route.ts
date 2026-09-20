import { analyzeContent } from "@/lib/ai";
import { withAI } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return withAI(req, (ctx, overrides) => analyzeContent(ctx, overrides));
}

export async function POST(req: Request) {
  return withAI(req, (ctx, overrides) => analyzeContent(ctx, overrides));
}
