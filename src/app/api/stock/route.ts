import { fail, ok, parseBody, requireFeature, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { analyzeProduct, summarize } from "@/lib/stock/margins";
import { productSchema } from "@/lib/stock/schemas";

export const dynamic = "force-dynamic";

/** Every product with its supplier comparison, verdict and alerts, plus a summary. */
export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    await requireFeature(workspaceId, "stock");
    const repo = await getRepository();
    const [products, quotes] = await Promise.all([repo.listProducts(workspaceId), repo.listSupplierQuotes(workspaceId)]);
    const analyses = products.map((p) => analyzeProduct(p, quotes));
    return ok({ analyses, summary: summarize(analyses) });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    await requireFeature(workspaceId, "stock");
    const body = await parseBody(req, productSchema);
    return ok(await (await getRepository()).createProduct(workspaceId, body), undefined, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
