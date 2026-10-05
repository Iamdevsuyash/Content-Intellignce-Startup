import { fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { assistantSettingsSchema } from "@/lib/customers/schemas";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    return ok(await (await getRepository()).getAssistantSettings(workspaceId));
  } catch (err) {
    return fail(err);
  }
}

export async function PUT(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const body = await parseBody(req, assistantSettingsSchema);
    return ok(await (await getRepository()).saveAssistantSettings(workspaceId, body));
  } catch (err) {
    return fail(err);
  }
}
