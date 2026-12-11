import "server-only";
import { z } from "zod";
import { ApiError, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { getRetentionStore, type RetentionStore } from "./index";
import type { ComplianceRuleset } from "@/lib/types";
import type { RetentionLanguage } from "./types";

export interface RetentionRequest {
  workspaceId: string;
  store: RetentionStore;
  /** Business name used in messages. */
  clinic: string;
  timeZone: string;
  /** Default language for new contacts, from the workspace's content language. */
  defaultLanguage: RetentionLanguage;
  /** Advertising rules the business's messages are checked against. */
  complianceRuleset: ComplianceRuleset;
  /** The business's Google review link, or "" (then no review requests are suggested). */
  reviewUrl: string;
}

/** Shared setup for the retention routes: feature flag, workspace access, store, and business settings. */
export async function resolveRetention(req: Request, options?: { requireWrite?: boolean }): Promise<RetentionRequest> {
  if (!FEATURES.retention) throw new ApiError("Not found", 404);
  const { workspaceId } = await resolveWorkspaceFromRequest(req, options);
  const workspace = await (await getRepository()).getWorkspace(workspaceId);
  if (!workspace) throw new ApiError("Workspace not found", 404);
  return {
    workspaceId,
    store: await getRetentionStore(workspaceId, workspace.timezone),
    clinic: workspace.name,
    timeZone: workspace.timezone,
    defaultLanguage: workspace.brand.language.toLowerCase().startsWith("hi") ? "hi" : "en",
    complianceRuleset: workspace.details.compliance.ruleset,
    reviewUrl: workspace.details.contact.reviewUrl,
  };
}

const optionalText = z.string().max(500).nullable().optional();

/** Structural shape of a contact body; the values are checked by validateContactInput. */
export const contactBodySchema = z.object({
  name: z.string().max(200).optional(),
  phone: z.string().max(40).optional(),
  language: z.string().max(10).nullable().optional(),
  treatment: optionalText,
  lastVisitOn: z.string().max(10).nullable().optional(),
  followUpOn: z.string().max(10).nullable().optional(),
  appointmentAt: z.string().max(40).nullable().optional(),
  recallAfterDays: z.union([z.number(), z.string().max(5)]).nullable().optional(),
  consent: z.enum(["confirmed", "unknown"]).optional(),
  notes: optionalText,
});

export const contactPatchSchema = contactBodySchema.extend({ optedOut: z.boolean().optional() });
