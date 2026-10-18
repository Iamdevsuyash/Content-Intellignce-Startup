import "server-only";
import { describeMarketingConfig } from "./cloud";
import { whatsappKeyConfigured } from "./credentials";
import { actualCost, resolvePricing } from "./pricing";
import type { WaStore } from "./store";
import type { CampaignStats, WaAccount, WaCampaign, WaContact, WaTemplate } from "./types";

export interface CampaignSummary extends WaCampaign {
  templateName: string;
  stats: CampaignStats;
  /** Billable messages Meta reported × the configured rate. Null without a rate. */
  actualCost: number | null;
}

export interface WaOverview {
  setup: { provider: "meta" | "mock" | null; webhookReady: boolean; embeddedSignupReady: boolean; tokenKeyConfigured: boolean };
  pricing: { perMessage: number; currency: string } | null;
  account: WaAccount | null;
  templates: WaTemplate[];
  contacts: WaContact[];
  campaigns: CampaignSummary[];
}

/** Everything the WhatsApp page shows, for one workspace. Never includes the access token. */
export async function loadOverview(store: WaStore, workspaceId: string): Promise<WaOverview> {
  const pricing = resolvePricing();
  const [account, templates, contacts, campaigns] = await Promise.all([store.getAccount(workspaceId), store.listTemplates(workspaceId), store.listContacts(workspaceId), store.listCampaigns(workspaceId)]);
  const names = new Map(templates.map((t) => [t.id, t.name]));
  const summaries = await Promise.all(
    campaigns.map(async (c): Promise<CampaignSummary> => {
      const stats = await store.getCampaignStats(workspaceId, c.id);
      return { ...c, templateName: names.get(c.templateId) ?? "(deleted template)", stats, actualCost: actualCost(stats.billable, pricing) };
    }),
  );
  const setup = describeMarketingConfig();
  return { setup: { ...setup, tokenKeyConfigured: whatsappKeyConfigured() }, pricing, account, templates, contacts, campaigns: summaries };
}
