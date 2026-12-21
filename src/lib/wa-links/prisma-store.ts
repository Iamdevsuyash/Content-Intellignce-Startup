import type { PrismaClient, WaLink as WaLinkRow } from "@prisma/client";
import { DuplicateWaLinkError, type WaLinkStore } from "./store";
import type { WaLink, WaLinkCreate } from "./types";

function toLink(r: WaLinkRow): WaLink {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    code: r.code,
    generationId: r.generationId,
    label: r.label,
    message: r.message,
    clicks: r.clicks,
    lastClickAt: r.lastClickAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

const isUniqueViolation = (err: unknown) => typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";

export class PrismaWaLinkStore implements WaLinkStore {
  constructor(private readonly db: PrismaClient) {}

  async findByGeneration(workspaceId: string, generationId: string) {
    const row = await this.db.waLink.findFirst({ where: { workspaceId, generationId } });
    return row ? toLink(row) : null;
  }

  async findByCode(code: string) {
    const row = await this.db.waLink.findUnique({ where: { code } });
    return row ? toLink(row) : null;
  }

  async create(data: WaLinkCreate) {
    try {
      return toLink(await this.db.waLink.create({ data }));
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateWaLinkError();
      throw err;
    }
  }

  async recordClick(code: string, at: Date) {
    await this.db.waLink.updateMany({ where: { code }, data: { clicks: { increment: 1 }, lastClickAt: at } });
  }

  async list(workspaceId: string, limit = 100) {
    const rows = await this.db.waLink.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" }, take: limit });
    return rows.map(toLink);
  }
}
