import { z } from "zod";
import { categorySchema, formatSchema, platformSchema, statusSchema } from "@/lib/ai/schemas";
import { fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import type { CalendarItem } from "@/lib/types";

export const dynamic = "force-dynamic";

const itemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  platform: platformSchema,
  format: formatSchema,
  category: categorySchema,
  status: statusSchema,
  notes: z.string().max(2000).optional(),
  predictedScore: z.number().min(0).max(100).optional(),
  source: z.enum(["manual", "ai", "trend"]).default("manual"),
});

export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const repo = await getRepository();
    return ok(await repo.listCalendar(workspaceId));
  } catch (err) {
    return fail(err);
  }
}

/** Upsert one or many items. */
export async function POST(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const body = await parseBody(req, z.union([itemSchema, z.array(itemSchema).max(100)]));
    const repo = await getRepository();
    const items = (Array.isArray(body) ? body : [body]).map((i) => ({ ...i, workspaceId }) as CalendarItem);
    return ok(await repo.upsertCalendarItems(workspaceId, items));
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const { id } = await parseBody(req, z.object({ id: z.string().min(1) }));
    const repo = await getRepository();
    await repo.deleteCalendarItem(workspaceId, id);
    return ok({ id });
  } catch (err) {
    return fail(err);
  }
}
