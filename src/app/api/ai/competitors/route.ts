import { analyzeCompetitors } from "@/lib/ai";
import { withAI } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return withAI(req, (ctx, overrides) => analyzeCompetitors(ctx, overrides));
}

export async function POST(req: Request) {
  return withAI(req, (ctx, overrides) => analyzeCompetitors(ctx, overrides));
}
