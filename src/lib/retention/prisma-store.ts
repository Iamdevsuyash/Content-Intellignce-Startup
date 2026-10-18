import type { Prisma, PrismaClient, RetentionContact as Row, RetentionOutreach as OutreachRow } from "@prisma/client";
import { advanceStatus } from "./status";
import { DuplicateContactError, type RetentionStore } from "./store";
import type { OutreachCreate, OutreachKind, OutreachStatus, OutreachUpdate, RetentionContact, RetentionContactUpdate, RetentionLanguage, RetentionOutreach } from "./types";
import type { ValidInput } from "./validate";

function toContact(r: Row): RetentionContact {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    name: r.name,
    phone: r.phone,
    language: r.language === "hi" ? "hi" : "en",
    treatment: r.treatment,
    lastVisitOn: r.lastVisitOn,
    recallAfterDays: r.recallAfterDays,
    followUpOn: r.followUpOn,
    appointmentAt: r.appointmentAt?.toISOString() ?? null,
    consent: r.consent === "confirmed" ? "confirmed" : "unknown",
    optedOutAt: r.optedOutAt?.toISOString() ?? null,
    notes: r.notes,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function toOutreach(r: OutreachRow): RetentionOutreach {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    contactId: r.contactId,
    kind: r.kind as OutreachKind,
    channel: r.channel === "whatsapp-api" ? "whatsapp-api" : "whatsapp-link",
    status: r.status as OutreachStatus,
    provider: r.provider,
    providerMessageId: r.providerMessageId,
    error: r.error,
    language: r.language === "hi" ? "hi" : "en",
    message: r.message,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";
}

/** Fields of a patch as Prisma column values; dates become Date objects, absent keys stay absent. */
function toColumns(patch: RetentionContactUpdate): Prisma.RetentionContactUncheckedUpdateInput {
  const { optedOut, appointmentAt, ...rest } = patch;
  const data: Prisma.RetentionContactUncheckedUpdateInput = {};
  for (const [key, value] of Object.entries(rest)) {
    if (value !== undefined) (data as Record<string, unknown>)[key] = value;
  }
  if (appointmentAt !== undefined) data.appointmentAt = appointmentAt ? new Date(appointmentAt) : null;
  if (optedOut === false) data.optedOutAt = null;
  return data;
}

export class PrismaRetentionStore implements RetentionStore {
  constructor(private readonly db: PrismaClient) {}

  async listContacts(workspaceId: string) {
    return (await this.db.retentionContact.findMany({ where: { workspaceId }, orderBy: { name: "asc" } })).map(toContact);
  }

  async getContact(workspaceId: string, id: string) {
    const row = await this.db.retentionContact.findFirst({ where: { id, workspaceId } });
    return row ? toContact(row) : null;
  }

  async createContact(workspaceId: string, input: ValidInput, defaultLanguage: RetentionLanguage) {
    try {
      const row = await this.db.retentionContact.create({
        data: { ...input, language: input.language ?? defaultLanguage, appointmentAt: input.appointmentAt ? new Date(input.appointmentAt) : null, workspaceId },
      });
      return toContact(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateContactError();
      throw err;
    }
  }

  async updateContact(workspaceId: string, id: string, patch: RetentionContactUpdate) {
    const current = await this.db.retentionContact.findFirst({ where: { id, workspaceId } });
    if (!current) return null;
    const data = toColumns(patch);
    if (patch.optedOut === true && !current.optedOutAt) data.optedOutAt = new Date();
    try {
      return toContact(await this.db.retentionContact.update({ where: { id }, data }));
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateContactError();
      throw err;
    }
  }

  async deleteContact(workspaceId: string, id: string) {
    await this.db.retentionContact.deleteMany({ where: { id, workspaceId } });
  }

  async upsertContacts(workspaceId: string, inputs: ValidInput[], defaultLanguage: RetentionLanguage) {
    const existing = new Map((await this.db.retentionContact.findMany({ where: { workspaceId, phone: { in: inputs.map((i) => i.phone) } } })).map((r) => [r.phone, r]));
    const creates: Prisma.RetentionContactCreateManyInput[] = [];
    const updates: Array<Prisma.PrismaPromise<unknown>> = [];
    for (const input of inputs) {
      const row = existing.get(input.phone);
      if (!row) {
        creates.push({ ...input, language: input.language ?? defaultLanguage, appointmentAt: input.appointmentAt ? new Date(input.appointmentAt) : null, workspaceId });
        continue;
      }
      // A file only overwrites what it actually carries; blank cells keep the stored value.
      const patch: RetentionContactUpdate = { name: input.name };
      if (input.language) patch.language = input.language;
      if (input.treatment) patch.treatment = input.treatment;
      if (input.lastVisitOn) patch.lastVisitOn = input.lastVisitOn;
      if (input.followUpOn) patch.followUpOn = input.followUpOn;
      if (input.appointmentAt) patch.appointmentAt = input.appointmentAt;
      if (input.recallAfterDays) patch.recallAfterDays = input.recallAfterDays;
      if (input.consent === "confirmed") patch.consent = "confirmed";
      if (input.notes) patch.notes = input.notes;
      updates.push(this.db.retentionContact.update({ where: { id: row.id }, data: toColumns(patch) }));
    }
    await this.db.$transaction([...(creates.length ? [this.db.retentionContact.createMany({ data: creates })] : []), ...updates]);
    return { created: creates.length, updated: updates.length };
  }

  async listOutreach(workspaceId: string, since: Date) {
    return (await this.db.retentionOutreach.findMany({ where: { workspaceId, createdAt: { gte: since } }, orderBy: { createdAt: "desc" } })).map(toOutreach);
  }

  async recordOutreach(workspaceId: string, data: OutreachCreate) {
    const contact = await this.db.retentionContact.findFirst({ where: { id: data.contactId, workspaceId }, select: { id: true } });
    if (!contact) return null;
    const { channel, status, provider, error, ...rest } = data;
    return toOutreach(
      await this.db.retentionOutreach.create({
        data: { ...rest, workspaceId, channel: channel ?? "whatsapp-link", status: status ?? "opened", provider: provider ?? null, error: error ?? null },
      }),
    );
  }

  async updateOutreach(workspaceId: string, id: string, patch: OutreachUpdate) {
    const current = await this.db.retentionOutreach.findFirst({ where: { id, workspaceId }, select: { id: true } });
    if (!current) return null;
    return toOutreach(await this.db.retentionOutreach.update({ where: { id }, data: patch }));
  }

  async applyDeliveryStatus(providerMessageId: string, status: OutreachStatus, error?: string | null) {
    const row = await this.db.retentionOutreach.findUnique({ where: { providerMessageId } });
    if (!row) return null;
    const advanced = advanceStatus(row.status as OutreachStatus, status);
    if (!advanced) return null;
    return toOutreach(await this.db.retentionOutreach.update({ where: { id: row.id }, data: { status: advanced, ...(advanced === "failed" ? { error: error ?? "Delivery failed" } : {}) } }));
  }

  async optOutByPhone(phone: string) {
    const { count } = await this.db.retentionContact.updateMany({ where: { phone, optedOutAt: null }, data: { optedOutAt: new Date() } });
    return count;
  }
}
