import { randomUUID } from "node:crypto";
import { DuplicateWaLinkError, type WaLinkStore } from "./store";
import type { WaLink, WaLinkCreate } from "./types";

/** In-process store for the demo workspace, database-less runs and tests. */
export class MemoryWaLinkStore implements WaLinkStore {
  private rows = new Map<string, WaLink>();

  async findByGeneration(workspaceId: string, generationId: string) {
    const row = [...this.rows.values()].find((r) => r.workspaceId === workspaceId && r.generationId === generationId);
    return row ? { ...row } : null;
  }

  async findByCode(code: string) {
    const row = [...this.rows.values()].find((r) => r.code === code);
    return row ? { ...row } : null;
  }

  async create(data: WaLinkCreate) {
    const clash = [...this.rows.values()].some((r) => r.code === data.code || (data.generationId !== null && r.workspaceId === data.workspaceId && r.generationId === data.generationId));
    if (clash) throw new DuplicateWaLinkError();
    const row: WaLink = { ...data, id: randomUUID(), clicks: 0, lastClickAt: null, createdAt: new Date().toISOString() };
    this.rows.set(row.id, row);
    return { ...row };
  }

  async recordClick(code: string, at: Date) {
    const row = [...this.rows.values()].find((r) => r.code === code);
    if (!row) return;
    row.clicks += 1;
    row.lastClickAt = at.toISOString();
  }

  async list(workspaceId: string, limit = 100) {
    return [...this.rows.values()]
      .filter((r) => r.workspaceId === workspaceId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map((r) => ({ ...r }));
  }
}
