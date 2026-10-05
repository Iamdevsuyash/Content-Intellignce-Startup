import { ApiError, fail, ok, parseBody, requireFeature, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { productPatchSchema, quoteSchema } from "@/lib/stock/schemas";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function gate(req: Request) {
  const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
  await requireFeature(workspaceId, "stock");
  return workspaceId;
}

/** Update a product (stock count, prices, sales, expiry). */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const workspaceId = await gate(req);
    const { id } = await params;
    const updated = await (await getRepository()).updateProduct(workspaceId, id, await parseBody(req, productPatchSchema));
    if (!updated) throw new ApiError("Product not found", 404);
    return ok(updated);
  } catch (err) {
    return fail(err);
  }
}

/** Add or update a supplier quote for this product (`id` in the body updates). */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const workspaceId = await gate(req);
    const { id } = await params;
    const repo = await getRepository();
    if (!(await repo.getProduct(workspaceId, id))) throw new ApiError("Product not found", 404);
    return ok(await repo.upsertSupplierQuote(workspaceId, id, await parseBody(req, quoteSchema)), undefined, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}

/** Delete the product, or one of its quotes with `?quote=<id>`. */
export async function DELETE(req: Request, { params }: Ctx) {
  try {
    const workspaceId = await gate(req);
    const { id } = await params;
    const repo = await getRepository();
    const quoteId = new URL(req.url).searchParams.get("quote");
    if (quoteId) await repo.deleteSupplierQuote(workspaceId, quoteId);
    else await repo.deleteProduct(workspaceId, id);
    return ok({ deleted: true });
  } catch (err) {
    return fail(err);
  }
}
