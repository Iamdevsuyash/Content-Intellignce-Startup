import { z } from "zod";

/** Structural shape of a contact body; the values are checked by validateContactInput. */
export const contactBody = z.object({
  name: z.string().max(200).optional(),
  phone: z.string().max(40).optional(),
  source: z.string().max(100).optional(),
  tags: z.array(z.string().max(60)).max(30).optional(),
  metadata: z.record(z.string().max(60), z.string().max(400)).optional(),
  consentStatus: z.enum(["opted_in", "unknown", "opted_out"]).optional(),
  consentSource: z.string().max(200).optional(),
  consentAt: z.string().max(40).nullable().optional(),
});

/** Structural shape of a campaign body; the values are checked by campaigns.ts. */
export const campaignBody = z.object({
  title: z.string().max(300).optional(),
  templateId: z.string().max(100).optional(),
  variables: z.array(z.object({ source: z.string().max(40), value: z.string().max(400).optional(), fallback: z.string().max(400).optional() })).max(20).optional(),
  mediaUrl: z.string().max(2000).nullable().optional(),
  audience: z.object({ type: z.string().max(10), tags: z.array(z.string().max(60)).max(30).optional() }).optional(),
});

export const launchBody = z.union([z.object({ mode: z.literal("now") }), z.object({ mode: z.literal("schedule"), at: z.string().max(40) })]);

/** An inbox reply; length and the 24-hour window are checked by inbox.ts. */
export const replyBody = z.object({ text: z.string().max(5000) });

/** Test mode only: a customer message to fake. */
export const simulateInboundBody = z.object({ phone: z.string().max(40), text: z.string().max(2000), name: z.string().max(100).optional() });
