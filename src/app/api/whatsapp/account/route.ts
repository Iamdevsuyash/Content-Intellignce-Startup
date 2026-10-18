import { z } from "zod";
import { ApiError, fail, ok, parseBody } from "@/lib/api";
import { connectAccount, disconnectAccount } from "@/lib/whatsapp/connection";
import { requireClient, resolveWa, waFail } from "@/lib/whatsapp/api";
import { whatsappKeyConfigured } from "@/lib/whatsapp/credentials";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  wabaId: z.string().max(40),
  phoneNumberId: z.string().max(40),
  /** A permanent System User token (or the business token from Embedded Signup). Encrypted at rest, never returned. */
  accessToken: z.string().max(1000),
});

/**
 * Connects the workspace's WhatsApp Business Account. Meta is asked to confirm the token works on that
 * phone number before anything is stored; the token is then encrypted and never sent back to the browser.
 */
export async function POST(req: Request) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const { client } = requireClient(ctx);
    if (!whatsappKeyConfigured()) throw new ApiError("WHATSAPP_TOKEN_KEY is not set; it encrypts the stored access token (generate one with `openssl rand -base64 32`).", 503);
    const input = await parseBody(req, bodySchema);
    const result = await connectAccount({ store: ctx.store, client, workspaceId: ctx.workspaceId, actorId: ctx.userId }, input);
    return ok(result, undefined, { status: 201 });
  } catch (err) {
    return waFail(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    await disconnectAccount({ store: ctx.store, workspaceId: ctx.workspaceId, actorId: ctx.userId });
    return ok({ disconnected: true });
  } catch (err) {
    return fail(err);
  }
}
