/**
 * Messaging cost. Meta bills per delivered template message by category and country; its webhooks say whether
 * a message is billable and its category but not an amount. So Sitare shows an *estimate* from a rate the
 * business configures (`WHATSAPP_PRICE_PER_MESSAGE`, `WHATSAPP_PRICE_CURRENCY`) and never invents one.
 * No subscription plan or quota is involved anywhere here.
 */

export interface Pricing {
  perMessage: number;
  currency: string;
}

type Env = Record<string, string | undefined>;

export function resolvePricing(env: Env = process.env): Pricing | null {
  const rate = Number(env.WHATSAPP_PRICE_PER_MESSAGE?.trim());
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return { perMessage: rate, currency: env.WHATSAPP_PRICE_CURRENCY?.trim().toUpperCase() || "INR" };
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

export function estimateCost(recipients: number, pricing: Pricing | null): number | null {
  return pricing ? round(recipients * pricing.perMessage) : null;
}

/** Charges for messages Meta reported as billable. Null without a configured rate. */
export function actualCost(billableMessages: number, pricing: Pricing | null): number | null {
  return pricing ? round(billableMessages * pricing.perMessage) : null;
}
