import { ApiError, fail, ok, parseBody } from "@/lib/api";
import { loadPortal, publicPortal } from "@/lib/customers/portal";
import { portalChatSchema } from "@/lib/customers/schemas";
import { answerCustomer } from "@/lib/customers/service";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ token: string }> };

/** Public, token-authenticated: the customer's own messages and assistant thread. */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    if (!FEATURES.customers) throw new ApiError("Not found", 404);
    const { token } = await params;
    const view = await loadPortal(token, { markRead: true });
    if (!view) throw new ApiError("This link is no longer valid. Ask the business for a new one.", 404);
    return ok(publicPortal(view));
  } catch (err) {
    return fail(err);
  }
}

/** Customer asks the assistant a question. Rate-limited per link. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    if (!FEATURES.customers) throw new ApiError("Not found", 404);
    const { token } = await params;
    const { message } = await parseBody(req, portalChatSchema);
    const view = await loadPortal(token);
    if (!view) throw new ApiError("This link is no longer valid.", 404);
    if (!view.assistant.enabled) throw new ApiError("The assistant is turned off. Please contact the business directly.", 403);
    if (!allow(token)) throw new ApiError("Too many messages. Please wait a minute.", 429);
    const turn = await answerCustomer(view.customerRecord, message);
    return ok({ reply: turn.reply, escalated: turn.escalated });
  } catch (err) {
    return fail(err);
  }
}

/* Simple per-process limiter: 10 messages per minute per link. */
const hits = new Map<string, number[]>();
function allow(token: string) {
  const now = Date.now();
  const recent = (hits.get(token) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 10) return false;
  hits.set(token, [...recent, now]);
  return true;
}
