import { z } from "zod";
import { ApiError, fail, ok, parseBody } from "@/lib/api";
import { resolveRetention } from "@/lib/retention/api";
import { getWhatsAppProvider, resolveWhatsAppConfig, whatsAppTemplateFor } from "@/lib/retention/providers";
import { sendViaApi, type BlockReason } from "@/lib/retention/send";
import { OUTREACH_KINDS, RETENTION_LANGUAGES } from "@/lib/retention/types";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  contactId: z.string().min(1),
  kind: z.enum(OUTREACH_KINDS),
  language: z.enum(RETENTION_LANGUAGES),
  /** The message as the owner edited it (ignored when an approved template is used). */
  message: z.string().min(1).max(2000),
});

const BLOCK_STATUS: Record<BlockReason, number> = { "opted-out": 409, cooldown: 409, "no-consent": 422, compliance: 422 };

/**
 * Sends one message through the configured WhatsApp Business API provider (opt-in; 503 when none is
 * configured). Every attempt is recorded, including blocked and failed ones. Phase 0's
 * POST /api/retention/outreach is unchanged and still records a wa.me link the owner opened.
 */
export async function POST(req: Request) {
  try {
    const ctx = await resolveRetention(req, { requireWrite: true });
    const cfg = resolveWhatsAppConfig();
    if (!cfg) throw new ApiError("Sending through the WhatsApp API is not set up (see WHATSAPP_PROVIDER).", 503);
    const input = await parseBody(req, bodySchema);
    const result = await sendViaApi(
      {
        store: ctx.store,
        workspaceId: ctx.workspaceId,
        clinic: ctx.clinic,
        timeZone: ctx.timeZone,
        ruleset: ctx.complianceRuleset,
        provider: getWhatsAppProvider(cfg),
        cfg,
        templateId: whatsAppTemplateFor(input.kind, input.language),
        reviewUrl: ctx.reviewUrl,
      },
      input,
    );
    if (!result) throw new ApiError("Contact not found", 404);
    if (result.outcome === "blocked") throw new ApiError(result.detail, BLOCK_STATUS[result.reason]);
    if (result.outcome === "failed") throw new ApiError(`WhatsApp could not send this message: ${result.detail}`, 502);
    return ok({ outreach: result.outreach, usedTemplate: result.usedTemplate }, undefined, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
