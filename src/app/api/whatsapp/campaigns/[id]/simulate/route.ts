import { z } from "zod";
import { ApiError, ok, parseBody } from "@/lib/api";
import { resolveWa, waFail } from "@/lib/whatsapp/api";
import { applyWebhookEvents, type WebhookEvent } from "@/lib/whatsapp/webhook";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ status: z.enum(["delivered", "read"]) });

/**
 * Test mode only (WHATSAPP_MARKETING_PROVIDER=mock): stands in for Meta's delivery callbacks so the results page can be
 * tried without a real account. It feeds the same handler real webhooks use. With the real provider this route does not exist.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    if (ctx.config?.provider !== "mock") throw new ApiError("Not found", 404);
    const { id } = await params;
    const { status } = await parseBody(req, bodySchema);
    const account = await ctx.store.getAccount(ctx.workspaceId);
    if (!account) throw new ApiError("Connect an account first", 409);
    if (!(await ctx.store.getCampaign(ctx.workspaceId, id))) throw new ApiError("Campaign not found", 404);
    const rows = await ctx.store.listRecipients(ctx.workspaceId, id);
    const events: WebhookEvent[] = rows
      .filter((r) => r.providerMessageId && ["submitted", "sent", "delivered"].includes(r.status))
      .flatMap((r) => (["sent", "delivered", "read"] as const).slice(0, status === "read" ? 3 : 2).map((s): WebhookEvent => ({ kind: "status", phoneNumberId: account.phoneNumberId, messageId: r.providerMessageId!, status: s, at: null, billable: true, pricingCategory: "marketing" })));
    return ok(await applyWebhookEvents(ctx.store, events));
  } catch (err) {
    return waFail(err);
  }
}
