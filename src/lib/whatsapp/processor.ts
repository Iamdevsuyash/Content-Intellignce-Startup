import { startCampaign, finalizeIfDone, type CampaignDeps } from "./campaigns";
import { contactEligibility, SKIP_REASON_TEXT } from "./consent";
import { backoffMs, classifyFailure, isAccountLevelFailure, MAX_ATTEMPTS } from "./errors";
import { CloudError, type CloudClient, type CloudCredentials } from "./cloud/types";
import { loadCredentials } from "./credentials";
import type { WaStore } from "./store";
import { resolveVariables } from "./templates";
import type { WaCampaign, WaRecipient, WaTemplate } from "./types";

export const DEFAULT_BATCH_SIZE = 25;
/** Concurrent sends inside a batch. Meta's default throughput is far higher; this keeps one batch short and gentle. */
const CONCURRENCY = 5;
/** A recipient stuck in `sending` this long belonged to a worker that died. */
export const STALE_SENDING_MS = 10 * 60_000;

export interface ProcessDeps {
  store: WaStore;
  client: CloudClient;
  now?: () => Date;
  batchSize?: number;
  /** Narrow to one tenant (the "process now" button). Without it, every tenant's due work (cron). */
  workspaceId?: string;
}

export interface ProcessSummary {
  recovered: number;
  promoted: number;
  claimed: number;
  submitted: number;
  retrying: number;
  failed: number;
  skipped: number;
  paused: number;
  completed: number;
}

/**
 * One bounded unit of work, safe to run from several workers at once:
 *  1. rows stuck in `sending` (a crashed worker) become failed-with-unknown-outcome, never re-sent;
 *  2. scheduled campaigns whose time has come are queued;
 *  3. up to `batchSize` due recipients are claimed (atomically, so each is held by one worker) and sent;
 *  4. campaigns with nothing left to send are marked completed.
 * Large campaigns are therefore drained over many short calls instead of one long request.
 */
export async function processDueWork(deps: ProcessDeps): Promise<ProcessSummary> {
  const { store, client, workspaceId } = deps;
  const now = deps.now ?? (() => new Date());
  const summary: ProcessSummary = { recovered: 0, promoted: 0, claimed: 0, submitted: 0, retrying: 0, failed: 0, skipped: 0, paused: 0, completed: 0 };

  summary.recovered = await store.recoverStaleSending(new Date(now().getTime() - STALE_SENDING_MS));

  for (const due of await store.listDueScheduledCampaigns(now())) {
    if (workspaceId && due.workspaceId !== workspaceId) continue;
    const cd: CampaignDeps = { store, workspaceId: due.workspaceId, actorId: null, now };
    const account = await store.getAccount(due.workspaceId);
    if (!account || account.status !== "connected") {
      const paused = await store.transitionCampaign(due.workspaceId, due.id, ["scheduled"], { status: "paused" });
      if (paused) {
        summary.paused++;
        await store.appendAudit(due.workspaceId, { actorId: null, action: "campaign.pause", entityType: "campaign", entityId: due.id, detail: { reason: "WhatsApp account not connected when the schedule came due" } });
      }
      continue;
    }
    try {
      await startCampaign(cd, due.id, ["scheduled"]);
      await store.appendAudit(due.workspaceId, { actorId: null, action: "campaign.start", entityType: "campaign", entityId: due.id, detail: { scheduledFor: due.scheduledFor } });
      summary.promoted++;
    } catch (err) {
      if (!(err instanceof Error) || !/changed while/.test(err.message)) console.error("[sitare/whatsapp] could not start scheduled campaign", due.id, err);
    }
  }

  const claimed = await store.claimDueRecipients(deps.batchSize ?? DEFAULT_BATCH_SIZE, now(), workspaceId);
  summary.claimed = claimed.length;

  const ctx = new BatchContext(store, now);
  const touched = new Map<string, Set<string>>();
  for (const r of claimed) {
    if (!touched.has(r.workspaceId)) touched.set(r.workspaceId, new Set());
    touched.get(r.workspaceId)!.add(r.campaignId);
  }
  for (const [ws, ids] of touched) for (const id of ids) await store.transitionCampaign(ws, id, ["queued"], { status: "sending" });

  for (let i = 0; i < claimed.length; i += CONCURRENCY) {
    const outcomes = await Promise.all(claimed.slice(i, i + CONCURRENCY).map((r) => sendOne(ctx, client, r)));
    for (const o of outcomes) summary[o]++;
  }

  for (const [ws, ids] of touched) {
    for (const id of ids) if (await finalizeIfDone({ store, workspaceId: ws, actorId: null, now }, id)) summary.completed++;
  }
  return summary;
}

/** Per-batch caches so a batch of 25 does not read the same campaign, template and credentials 25 times. */
class BatchContext {
  private campaigns = new Map<string, Promise<WaCampaign | null>>();
  private templates = new Map<string, Promise<WaTemplate | null>>();
  private creds = new Map<string, Promise<CloudCredentials | null>>();
  /** Workspaces whose account failed in this batch: the rest of their recipients are put back, untouched. */
  readonly halted = new Set<string>();
  constructor(
    readonly store: WaStore,
    readonly now: () => Date,
  ) {}
  campaign(ws: string, id: string) {
    const key = `${ws}:${id}`;
    if (!this.campaigns.has(key)) this.campaigns.set(key, this.store.getCampaign(ws, id));
    return this.campaigns.get(key)!;
  }
  template(ws: string, id: string) {
    const key = `${ws}:${id}`;
    if (!this.templates.has(key)) this.templates.set(key, this.store.getTemplate(ws, id));
    return this.templates.get(key)!;
  }
  credentials(ws: string) {
    if (!this.creds.has(ws)) this.creds.set(ws, loadCredentials(this.store, ws));
    return this.creds.get(ws)!;
  }
}

type Outcome = "submitted" | "retrying" | "failed" | "skipped" | "paused";

async function sendOne(ctx: BatchContext, client: CloudClient, r: WaRecipient): Promise<Outcome> {
  const { store } = ctx;
  const ws = r.workspaceId;
  const iso = () => ctx.now().toISOString();
  const skip = async (code: string, error: string): Promise<Outcome> => {
    await store.updateRecipient(ws, r.id, { status: "skipped", errorCode: code, error }, "sending");
    return "skipped";
  };
  const fail = async (code: string | null, error: string, extra: { outcomeUnknown?: boolean } = {}): Promise<Outcome> => {
    await store.updateRecipient(ws, r.id, { status: "failed", errorCode: code, error, failedAt: iso(), ...extra }, "sending");
    return "failed";
  };
  /** Gives the recipient back to the queue untouched (the attempt did not happen) and pauses the campaign. */
  const putBackAndPause = async (reason: string): Promise<Outcome> => {
    ctx.halted.add(ws);
    await store.updateRecipient(ws, r.id, { status: "queued", attempts: Math.max(0, r.attempts - 1), nextAttemptAt: iso() }, "sending");
    const paused = await store.transitionCampaign(ws, r.campaignId, ["queued", "sending"], { status: "paused" });
    if (paused) await store.appendAudit(ws, { actorId: null, action: "campaign.pause", entityType: "campaign", entityId: r.campaignId, detail: { reason } });
    return "paused";
  };

  if (ctx.halted.has(ws)) return putBackAndPause("WhatsApp account problem earlier in this batch");

  const campaign = await ctx.campaign(ws, r.campaignId);
  if (!campaign || campaign.status === "cancelled") return skip("cancelled", "Campaign cancelled");
  const contact = await store.getContact(ws, r.contactId);
  if (!contact) return skip("contact_removed", SKIP_REASON_TEXT.contact_removed);

  // Consent is re-checked now, not only when the campaign was queued: an opt-out in between is honoured.
  const eligible = contactEligibility(contact);
  if (!eligible.eligible) return skip(eligible.reason, SKIP_REASON_TEXT[eligible.reason]);

  const template = await ctx.template(ws, campaign.templateId);
  if (!template || template.status !== "APPROVED") return fail("template_not_approved", `The template is no longer approved by WhatsApp (${template?.status ?? "missing"}).`);
  const vars = resolveVariables(campaign.variables, contact);
  if (!vars.ok) return skip("missing_variable", `${SKIP_REASON_TEXT.missing_variable} ({{${vars.missingIndex}}})`);
  if (template.headerFormat === "IMAGE" || template.headerFormat === "VIDEO" || template.headerFormat === "DOCUMENT") {
    if (!campaign.mediaUrl) return fail("missing_media", "The template needs a header media file and the campaign has none.");
  }

  const creds = await ctx.credentials(ws);
  if (!creds) return putBackAndPause("WhatsApp account is not connected or its token is no longer valid");

  try {
    const sent = await client.sendTemplate(creds, {
      to: r.phone,
      templateName: template.name,
      language: template.language,
      bodyValues: vars.values,
      headerMedia: campaign.mediaUrl && template.headerFormat !== "NONE" && template.headerFormat !== "TEXT" ? { format: template.headerFormat, url: campaign.mediaUrl } : undefined,
    });
    await store.updateRecipient(ws, r.id, { status: "submitted", providerMessageId: sent.messageId, providerResponse: sent.raw, submittedAt: iso(), error: null, errorCode: null }, "sending");
    return "submitted";
  } catch (err) {
    if (!(err instanceof CloudError)) {
      // Unexpected: we cannot tell whether anything was sent, so do not retry.
      return fail("unexpected", "An unexpected error stopped this send; it may or may not have gone out.", { outcomeUnknown: true });
    }
    const f = err.failure;
    if (isAccountLevelFailure(f)) {
      if (f.code === 190 || f.httpStatus === 401) await store.updateAccount(ws, { status: "invalid" });
      return putBackAndPause(`WhatsApp account problem: ${f.message}`);
    }
    const kind = classifyFailure(f);
    const code = f.code !== undefined ? String(f.code) : f.httpStatus !== undefined ? `http_${f.httpStatus}` : null;
    if (kind === "transient") {
      if (r.attempts >= MAX_ATTEMPTS) return fail(code, `${f.message} (gave up after ${MAX_ATTEMPTS} attempts)`);
      await store.updateRecipient(ws, r.id, { status: "queued", errorCode: code, error: f.message, nextAttemptAt: new Date(ctx.now().getTime() + backoffMs(r.attempts)).toISOString() }, "sending");
      return "retrying";
    }
    if (kind === "unknown") return fail(code, `${f.message} It may or may not have been delivered, so it was not retried.`, { outcomeUnknown: true });
    return fail(code, f.message);
  }
}
