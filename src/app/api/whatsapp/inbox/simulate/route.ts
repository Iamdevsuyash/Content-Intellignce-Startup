import { ApiError, ok, parseBody } from "@/lib/api";
import { normalizePhone } from "@/lib/retention/phone";
import { resolveInbox, waFail } from "@/lib/whatsapp/api";
import { simulateInboundBody } from "@/lib/whatsapp/schemas";
import { applyWebhookEvents } from "@/lib/whatsapp/webhook";

export const dynamic = "force-dynamic";

/**
 * Test mode only (WHATSAPP_MARKETING_PROVIDER=mock): stands in for a customer writing to the business, so the inbox
 * can be tried without a real account. It feeds the same handler real webhooks use. With the real provider this
 * route does not exist.
 */
export async function POST(req: Request) {
  try {
    const ctx = await resolveInbox(req, { requireWrite: true });
    if (ctx.config?.provider !== "mock") throw new ApiError("Not found", 404);
    const body = await parseBody(req, simulateInboundBody);
    const phone = normalizePhone(body.phone);
    if (!phone) throw new ApiError("Enter a valid mobile number.", 400);
    const text = body.text.trim();
    if (!text) throw new ApiError("Write the customer's message.", 400);
    const account = await ctx.store.getAccount(ctx.workspaceId);
    if (!account) throw new ApiError("Connect an account first", 409);
    const summary = await applyWebhookEvents(
      ctx.store,
      [{ kind: "inbound", phoneNumberId: account.phoneNumberId, from: phone, text, type: "text", profileName: body.name?.trim() ?? "", at: null, messageId: `wamid.mock_in_${crypto.randomUUID()}` }],
      undefined,
      { inbox: true },
    );
    return ok(summary, undefined, { status: 201 });
  } catch (err) {
    return waFail(err);
  }
}
