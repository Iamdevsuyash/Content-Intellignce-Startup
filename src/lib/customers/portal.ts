import "server-only";
import { isRegulatedHealth } from "@/lib/coworker/playbooks";
import { getRepository } from "@/lib/data";
import { hasFeature } from "@/lib/plans";
import type { Customer, CustomerMessage } from "@/lib/types";
import { assistantGreeting, assistantName } from "./service";

/** What a customer may see in their portal — never the business's private notes. */
export interface PortalView {
  business: { name: string; handle: string; location: string; colors: string[]; logoAssetId: string | null; healthcare: boolean };
  customer: { firstName: string };
  assistant: { enabled: boolean; name: string; greeting: string };
  messages: Pick<CustomerMessage, "id" | "kind" | "sender" | "title" | "body" | "data" | "createdAt" | "readAt">[];
  /** Server-side only; stripped by `publicPortal` before reaching the browser. */
  customerRecord: Customer;
}

const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export async function loadPortal(token: string, opts: { markRead?: boolean } = {}): Promise<PortalView | null> {
  if (!TOKEN.test(token)) return null;
  const repo = await getRepository();
  const customer = await repo.getCustomerByToken(token);
  if (!customer) return null;
  const workspace = await repo.getWorkspace(customer.workspaceId);
  if (!workspace) return null;
  const [settings, messages] = await Promise.all([repo.getAssistantSettings(workspace.id), repo.listCustomerMessages(workspace.id, customer.id)]);
  if (opts.markRead) {
    await repo.markCustomerMessagesRead(workspace.id, customer.id, ["business", "assistant"]);
    await repo.updateCustomer(workspace.id, customer.id, { lastSeenAt: new Date().toISOString() });
  }
  return {
    business: {
      name: workspace.name,
      handle: workspace.handle,
      location: workspace.location,
      colors: workspace.brand.colors,
      logoAssetId: workspace.brand.logoAssetId,
      healthcare: isRegulatedHealth(workspace.industry),
    },
    customer: { firstName: customer.name.split(" ")[0] },
    assistant: { enabled: settings.enabled && hasFeature(workspace, "customers"), name: assistantName(settings, workspace), greeting: assistantGreeting(settings, workspace, customer) },
    messages: messages.map(({ id, kind, sender, title, body, data, createdAt, readAt }) => ({ id, kind, sender, title, body, data, createdAt, readAt })),
    customerRecord: customer,
  };
}

export type PublicPortalView = Omit<PortalView, "customerRecord">;

/** The browser-safe part of the view. */
export function publicPortal(view: PortalView): PublicPortalView {
  return { business: view.business, customer: view.customer, assistant: view.assistant, messages: view.messages };
}
