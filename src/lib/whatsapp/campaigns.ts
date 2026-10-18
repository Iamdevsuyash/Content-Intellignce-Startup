import { selectRecipients, SKIP_REASON_TEXT, type SkipReason } from "./consent";
import { estimateCost, type Pricing } from "./pricing";
import type { CampaignCreate, RecipientCreate, WaStore } from "./store";
import { checkVariableSpecs, renderTemplate, resolveVariables, validateMediaUrl } from "./templates";
import type { Audience, VariableSpec, WaCampaign, WaTemplate } from "./types";
import { normalizeTag, validateTitle } from "./validate";

export class CampaignError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export interface CampaignDeps {
  store: WaStore;
  workspaceId: string;
  actorId: string | null;
  /** The configured per-message rate, or null (then no cost is shown). */
  pricing?: Pricing | null;
  now?: () => Date;
}

const nowOf = (d: CampaignDeps) => (d.now ? d.now() : new Date());

/** Earliest a campaign may be scheduled ahead, so the cron has time to pick it up. */
const MIN_SCHEDULE_LEAD_MS = 60_000;

export interface CampaignInput {
  title?: unknown;
  templateId?: unknown;
  variables?: unknown;
  mediaUrl?: unknown;
  audience?: unknown;
}

const SOURCES = new Set(["contact.name", "contact.firstName", "contact.phone", "contact.meta", "literal"]);

function parseVariables(raw: unknown): VariableSpec[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 20) throw new CampaignError("Variables must be a list of at most 20 entries.");
  return raw.map((v, i) => {
    const o = (v ?? {}) as Record<string, unknown>;
    if (typeof o.source !== "string" || !SOURCES.has(o.source)) throw new CampaignError(`Variable {{${i + 1}}} has an unknown source.`);
    const value = typeof o.value === "string" ? o.value : "";
    const fallback = typeof o.fallback === "string" && o.fallback.trim() ? o.fallback : undefined;
    if (value.length > 200 || (fallback?.length ?? 0) > 200) throw new CampaignError(`Variable {{${i + 1}}} is too long (200 characters max).`);
    return { source: o.source as VariableSpec["source"], value, ...(fallback ? { fallback } : {}) };
  });
}

function parseAudience(raw: unknown): Audience {
  if (raw === undefined || raw === null) return { type: "all" };
  const o = raw as { type?: unknown; tags?: unknown };
  if (o.type === "all") return { type: "all" };
  if (o.type === "tags" && Array.isArray(o.tags)) {
    const tags = [...new Set(o.tags.filter((t): t is string => typeof t === "string").map(normalizeTag).filter(Boolean))];
    if (tags.length === 0) throw new CampaignError("Pick at least one tag, or send to all opted-in contacts.");
    if (tags.length > 20) throw new CampaignError("At most 20 tags in a segment.");
    return { type: "tags", tags };
  }
  throw new CampaignError("Audience must be all contacts or a list of tags.");
}

async function loadTemplate(store: WaStore, workspaceId: string, templateId: unknown): Promise<WaTemplate> {
  if (typeof templateId !== "string" || !templateId) throw new CampaignError("Choose a template.");
  const template = await store.getTemplate(workspaceId, templateId);
  if (!template) throw new CampaignError("That template does not exist in this workspace.", 404);
  return template;
}

function parseMedia(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") throw new CampaignError("Media must be a URL.");
  const problem = validateMediaUrl(raw);
  if (problem) throw new CampaignError(problem);
  return raw.trim();
}

/** Validates a draft as typed. Approval, media and recipients are enforced at launch, so a draft can be saved half-finished. */
async function parseDraft(deps: CampaignDeps, input: CampaignInput): Promise<Omit<CampaignCreate, "scheduledFor" | "createdById">> {
  const title = validateTitle(input.title);
  if (!title.ok) throw new CampaignError(title.error);
  const template = await loadTemplate(deps.store, deps.workspaceId, input.templateId);
  const variables = parseVariables(input.variables);
  const problem = checkVariableSpecs(variables, template.bodyVariables);
  if (problem) throw new CampaignError(problem);
  return { title: title.value, templateId: template.id, variables, mediaUrl: parseMedia(input.mediaUrl), audience: parseAudience(input.audience) };
}

export async function createDraft(deps: CampaignDeps, input: CampaignInput): Promise<WaCampaign> {
  const draft = await parseDraft(deps, input);
  const campaign = await deps.store.createCampaign(deps.workspaceId, { ...draft, scheduledFor: null, createdById: deps.actorId });
  await deps.store.appendAudit(deps.workspaceId, { actorId: deps.actorId, action: "campaign.create", entityType: "campaign", entityId: campaign.id, detail: { title: campaign.title } });
  return campaign;
}

export async function updateDraft(deps: CampaignDeps, id: string, input: CampaignInput): Promise<WaCampaign> {
  const existing = await requireCampaign(deps, id);
  if (existing.status !== "draft") throw new CampaignError("Only drafts can be edited. Cancel it or create a new campaign.", 409);
  const draft = await parseDraft(deps, { ...existing, ...input });
  const updated = await deps.store.transitionCampaign(deps.workspaceId, id, ["draft"], draft);
  if (!updated) throw new CampaignError("The campaign changed while you were editing it. Reload and try again.", 409);
  await deps.store.appendAudit(deps.workspaceId, { actorId: deps.actorId, action: "campaign.update", entityType: "campaign", entityId: id });
  return updated;
}

export async function deleteDraft(deps: CampaignDeps, id: string): Promise<void> {
  const existing = await requireCampaign(deps, id);
  if (existing.status !== "draft") throw new CampaignError("Only drafts can be deleted; sent campaigns stay as a record.", 409);
  await deps.store.deleteCampaign(deps.workspaceId, id);
  await deps.store.appendAudit(deps.workspaceId, { actorId: deps.actorId, action: "campaign.delete", entityType: "campaign", entityId: id, detail: { title: existing.title } });
}

async function requireCampaign(deps: CampaignDeps, id: string): Promise<WaCampaign> {
  const c = await deps.store.getCampaign(deps.workspaceId, id);
  if (!c) throw new CampaignError("Campaign not found.", 404);
  return c;
}

export interface CampaignPreview {
  template: WaTemplate;
  /** The message as the first recipient would see it (or with placeholders when nobody is eligible). */
  renderedBody: string;
  sampleContactName: string | null;
  headerFormat: WaTemplate["headerFormat"];
  mediaUrl: string | null;
  /** Contacts who would receive it and be skipped, after the audience, consent and variable checks. */
  recipientCount: number;
  skipped: { reason: SkipReason | "missing_variable"; label: string; count: number }[];
  estimatedCost: number | null;
  currency: string | null;
  /** Everything that stops this campaign from being sent right now. Empty means it can be launched. */
  blockers: string[];
}

/** What launching would do, without sending or saving anything. The estimate shown here is the one confirmed at launch. */
export async function previewCampaign(deps: CampaignDeps, id: string): Promise<CampaignPreview> {
  const campaign = await requireCampaign(deps, id);
  const template = await deps.store.getTemplate(deps.workspaceId, campaign.templateId);
  if (!template) throw new CampaignError("This campaign's template no longer exists.", 409);
  const contacts = await deps.store.listContacts(deps.workspaceId);
  const { eligible, skipped } = selectRecipients(contacts, campaign.audience);

  const counts = new Map<SkipReason | "missing_variable", number>();
  for (const s of skipped) counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
  const sendable = [];
  for (const c of eligible) {
    const r = resolveVariables(campaign.variables, c);
    if (r.ok) sendable.push({ contact: c, values: r.values });
    else counts.set("missing_variable", (counts.get("missing_variable") ?? 0) + 1);
  }

  const blockers = await launchBlockers(deps, campaign, template, sendable.length);
  const sample = sendable[0];
  const pricing = deps.pricing ?? null;
  return {
    template,
    renderedBody: renderTemplate(template.body, sample?.values ?? campaign.variables.map((v, i) => (v.source === "literal" ? v.value : `{{${i + 1}}}`))),
    sampleContactName: sample?.contact.name ?? null,
    headerFormat: template.headerFormat,
    mediaUrl: campaign.mediaUrl,
    recipientCount: sendable.length,
    skipped: [...counts.entries()].map(([reason, count]) => ({ reason, label: SKIP_REASON_TEXT[reason], count })),
    estimatedCost: estimateCost(sendable.length, pricing),
    currency: pricing?.currency ?? null,
    blockers,
  };
}

const MEDIA_HEADERS = new Set(["IMAGE", "VIDEO", "DOCUMENT"]);

async function launchBlockers(deps: CampaignDeps, campaign: WaCampaign, template: WaTemplate, sendable: number): Promise<string[]> {
  const out: string[] = [];
  const account = await deps.store.getAccount(deps.workspaceId);
  if (!account) out.push("Connect a WhatsApp Business Account first.");
  else if (account.status !== "connected") out.push("The WhatsApp connection needs attention: reconnect the account.");
  if (template.status !== "APPROVED") out.push(`The template "${template.name}" is ${template.status.toLowerCase()}, not approved by WhatsApp. Only approved templates can be sent.`);
  if (MEDIA_HEADERS.has(template.headerFormat) && !campaign.mediaUrl) out.push(`This template needs a ${template.headerFormat.toLowerCase()} for its header.`);
  if (sendable === 0) out.push("No contacts would receive this: nobody in the audience has recorded consent and the data needed for the template.");
  return out;
}

export type LaunchMode = { mode: "now" } | { mode: "schedule"; at: string };

/**
 * Starts a draft: sends now (queues every eligible recipient for the worker; nothing is sent in this call) or
 * schedules it. The draft → queued/scheduled transition is atomic, so a double click launches once.
 */
export async function launchCampaign(deps: CampaignDeps, id: string, how: LaunchMode): Promise<WaCampaign> {
  const campaign = await requireCampaign(deps, id);
  if (campaign.status !== "draft") throw new CampaignError(`This campaign is already ${campaign.status}.`, 409);
  const preview = await previewCampaign(deps, id);
  if (preview.blockers.length) throw new CampaignError(preview.blockers[0], 422);

  const now = nowOf(deps);
  const estimate = { estimatedCost: preview.estimatedCost, costCurrency: preview.currency };

  if (how.mode === "schedule") {
    const at = new Date(how.at);
    if (Number.isNaN(at.getTime())) throw new CampaignError("Pick a valid date and time.");
    if (at.getTime() < now.getTime() + MIN_SCHEDULE_LEAD_MS) throw new CampaignError("Schedule at least a minute ahead.");
    const scheduled = await deps.store.transitionCampaign(deps.workspaceId, id, ["draft"], { status: "scheduled", scheduledFor: at.toISOString(), ...estimate });
    if (!scheduled) throw new CampaignError("The campaign changed while you were launching it. Reload and try again.", 409);
    await deps.store.appendAudit(deps.workspaceId, { actorId: deps.actorId, action: "campaign.schedule", entityType: "campaign", entityId: id, detail: { scheduledFor: scheduled.scheduledFor, recipients: preview.recipientCount } });
    return scheduled;
  }

  const started = await startCampaign(deps, id, ["draft"], estimate);
  await deps.store.appendAudit(deps.workspaceId, { actorId: deps.actorId, action: "campaign.launch", entityType: "campaign", entityId: id, detail: { recipients: preview.recipientCount } });
  return started;
}

/**
 * Moves a campaign to `queued` and writes its recipient rows (idempotent: the unique campaign+contact pair
 * ignores repeats). Recipients who cannot receive it are recorded as `skipped` with the reason, so the results
 * page can explain every contact in the audience. If writing the queue fails the campaign goes back to where it was.
 */
export async function startCampaign(deps: CampaignDeps, id: string, from: WaCampaign["status"][], extra: { estimatedCost?: number | null; costCurrency?: string | null } = {}): Promise<WaCampaign> {
  const { store, workspaceId } = deps;
  const now = nowOf(deps);
  const claimed = await store.transitionCampaign(workspaceId, id, from, { status: "queued", launchedAt: now.toISOString(), ...extra });
  if (!claimed) throw new CampaignError("The campaign changed while you were launching it. Reload and try again.", 409);
  try {
    const contacts = await store.listContacts(workspaceId);
    const { eligible, skipped } = selectRecipients(contacts, claimed.audience);
    const rows: RecipientCreate[] = [];
    for (const c of eligible) {
      const r = resolveVariables(claimed.variables, c);
      rows.push(r.ok ? { contactId: c.id, phone: c.phone, status: "queued" } : { contactId: c.id, phone: c.phone, status: "skipped", errorCode: "missing_variable", error: `${SKIP_REASON_TEXT.missing_variable} ({{${r.missingIndex}}})` });
    }
    for (const s of skipped) rows.push({ contactId: s.contact.id, phone: s.contact.phone, status: "skipped", errorCode: s.reason, error: SKIP_REASON_TEXT[s.reason] });
    await store.enqueueRecipients(workspaceId, id, rows);
  } catch (err) {
    await store.transitionCampaign(workspaceId, id, ["queued"], { status: from[0], launchedAt: null });
    throw err;
  }
  await finalizeIfDone(deps, id);
  return (await store.getCampaign(workspaceId, id)) ?? claimed;
}

/** Marks a campaign completed once nothing is waiting to be sent. */
export async function finalizeIfDone(deps: CampaignDeps, id: string): Promise<boolean> {
  if ((await deps.store.countPendingRecipients(deps.workspaceId, id)) > 0) return false;
  const done = await deps.store.transitionCampaign(deps.workspaceId, id, ["queued", "sending"], { status: "completed", completedAt: nowOf(deps).toISOString() });
  return Boolean(done);
}

/** Stops a campaign: waiting recipients are skipped. Messages already handed to Meta cannot be recalled. */
export async function cancelCampaign(deps: CampaignDeps, id: string): Promise<{ campaign: WaCampaign; skipped: number }> {
  const cancelled = await deps.store.transitionCampaign(deps.workspaceId, id, ["scheduled", "queued", "sending", "paused"], { status: "cancelled", completedAt: nowOf(deps).toISOString() });
  if (!cancelled) {
    await requireCampaign(deps, id);
    throw new CampaignError("This campaign can no longer be cancelled.", 409);
  }
  const skipped = await deps.store.skipQueuedRecipients(deps.workspaceId, id, "Campaign cancelled");
  await deps.store.appendAudit(deps.workspaceId, { actorId: deps.actorId, action: "campaign.cancel", entityType: "campaign", entityId: id, detail: { skippedRecipients: skipped } });
  return { campaign: cancelled, skipped };
}

/** Continues a paused campaign (after the account problem that paused it was fixed). */
export async function resumeCampaign(deps: CampaignDeps, id: string): Promise<WaCampaign> {
  const account = await deps.store.getAccount(deps.workspaceId);
  if (!account || account.status !== "connected") throw new CampaignError("Reconnect the WhatsApp account before resuming.", 409);
  const resumed = await deps.store.transitionCampaign(deps.workspaceId, id, ["paused"], { status: "queued" });
  if (!resumed) {
    await requireCampaign(deps, id);
    throw new CampaignError("Only a paused campaign can be resumed.", 409);
  }
  await deps.store.appendAudit(deps.workspaceId, { actorId: deps.actorId, action: "campaign.resume", entityType: "campaign", entityId: id });
  return resumed;
}
