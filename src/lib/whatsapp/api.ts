import "server-only";
import { ApiError, fail, resolveWorkspaceFromRequest } from "@/lib/api";
import { FEATURES } from "@/lib/features";
import { CampaignError, type CampaignDeps } from "./campaigns";
import { getCloudClient, resolveMarketingConfig, type CloudClient, type MarketingConfig } from "./cloud";
import { ConnectionError } from "./connection";
import { InboxError } from "./inbox";
import { DuplicateContactError, getWaStore, PhoneNumberInUseError, type WaStore } from "./index";
import { resolvePricing, type Pricing } from "./pricing";

export interface WaRequest {
  workspaceId: string;
  userId: string | null;
  isDemo: boolean;
  store: WaStore;
  /** Null when WHATSAPP_MARKETING_PROVIDER is not set: the page then shows setup guidance. */
  config: MarketingConfig | null;
  pricing: Pricing | null;
}

/** Shared setup for the WhatsApp routes: feature flag, workspace access and role, store, configuration. */
export async function resolveWa(req: Request, options?: { requireWrite?: boolean }): Promise<WaRequest> {
  if (!FEATURES.whatsappMarketing) throw new ApiError("Not found", 404);
  const { workspaceId, userId, isDemo } = await resolveWorkspaceFromRequest(req, options);
  return { workspaceId, userId, isDemo, store: await getWaStore(workspaceId), config: resolveMarketingConfig(), pricing: resolvePricing() };
}

/** Like resolveWa, for the inbox routes: 404 while the `whatsappInbox` flag is off. */
export async function resolveInbox(req: Request, options?: { requireWrite?: boolean }): Promise<WaRequest> {
  if (!FEATURES.whatsappInbox) throw new ApiError("Not found", 404);
  return resolveWa(req, options);
}

/** The configured Cloud client, or a 503 that says what to set. */
export function requireClient(ctx: WaRequest): { config: MarketingConfig; client: CloudClient } {
  if (!ctx.config) throw new ApiError("WhatsApp marketing is not set up on this deployment (set WHATSAPP_MARKETING_PROVIDER to meta, or mock for testing).", 503);
  return { config: ctx.config, client: getCloudClient(ctx.config) };
}

export const campaignDeps = (ctx: WaRequest): CampaignDeps => ({ store: ctx.store, workspaceId: ctx.workspaceId, actorId: ctx.userId, pricing: ctx.pricing });

/** The route error handler: domain errors keep their message and status; anything else is a 500. */
export function waFail(err: unknown) {
  if (err instanceof CampaignError || err instanceof ConnectionError || err instanceof InboxError) return fail(new ApiError(err.message, err.status));
  if (err instanceof DuplicateContactError) return fail(new ApiError(err.message, 409));
  if (err instanceof PhoneNumberInUseError) return fail(new ApiError(err.message, 409));
  return fail(err);
}
