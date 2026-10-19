import { z } from "zod";
import { ApiError, ok, parseBody } from "@/lib/api";
import { exchangeSignupCode } from "@/lib/whatsapp/cloud/meta";
import { connectAccount } from "@/lib/whatsapp/connection";
import { requireClient, resolveWa, waFail } from "@/lib/whatsapp/api";
import { CloudError } from "@/lib/whatsapp/cloud/types";
import { whatsappKeyConfigured } from "@/lib/whatsapp/credentials";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  /** The code Meta's Embedded Signup returns in the browser. */
  code: z.string().min(1).max(2000),
  wabaId: z.string().max(40),
  phoneNumberId: z.string().max(40),
});

/**
 * Finishes Meta's Embedded Signup: exchanges the browser's code for a business token on the server (the app
 * secret never reaches the browser), then connects like the manual flow. Needs META_APP_ID and META_APP_SECRET
 * and a Meta app approved for Embedded Signup. The browser-side launcher is not part of this build.
 */
export async function POST(req: Request) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const { config, client } = requireClient(ctx);
    if (config.provider !== "meta" || !config.appId || !config.appSecret) throw new ApiError("Embedded Signup needs WHATSAPP_MARKETING_PROVIDER=meta with META_APP_ID and META_APP_SECRET.", 503);
    if (!whatsappKeyConfigured()) throw new ApiError("WHATSAPP_TOKEN_KEY is not set; it encrypts the stored access token.", 503);
    const input = await parseBody(req, bodySchema);
    let accessToken: string;
    try {
      accessToken = await exchangeSignupCode({ code: input.code, appId: config.appId, appSecret: config.appSecret, baseUrl: config.graphBaseUrl, version: config.graphVersion });
    } catch (err) {
      if (err instanceof CloudError) throw new ApiError(err.message, err.failure.network ? 502 : 422);
      throw err;
    }
    const result = await connectAccount({ store: ctx.store, client, workspaceId: ctx.workspaceId, actorId: ctx.userId }, { wabaId: input.wabaId, phoneNumberId: input.phoneNumberId, accessToken });
    return ok(result, undefined, { status: 201 });
  } catch (err) {
    return waFail(err);
  }
}
