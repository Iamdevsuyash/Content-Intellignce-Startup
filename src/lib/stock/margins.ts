/**
 * Margin engine for Stock & Margins. Pure functions, no I/O.
 *
 * The problem it solves: a shop compares wholesalers on invoice price, but the real cost depends
 * on schemes ("10 + 1 free"), cash discounts and credit days, and whether an item is worth
 * shelf space depends on margin *and* how fast it sells. This turns quotes into:
 *  - effective cost per unit (after scheme and discount),
 *  - credit-adjusted cost (money you keep for N days is worth something: CAPITAL_COST_PER_YEAR),
 *  - true margin per supplier and the best supplier,
 *  - a verdict per product (star / keep / renegotiate / review) plus reorder and expiry alerts,
 *  - monthly profit and the saving from switching to the best supplier.
 */
import type { Product, SupplierQuote } from "@/lib/types";

/** Yearly cost of money for a small business (credit-card / OD rate territory). */
export const CAPITAL_COST_PER_YEAR = 0.18;
export const TARGET_MARGIN_PCT = 20;
export const LOW_MARGIN_PCT = 12;
export const EXPIRY_WARNING_DAYS = 60;

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Cost per unit after the cash discount and the free goods of the scheme. */
export function effectiveCost(q: Pick<SupplierQuote, "costPrice" | "schemeBuy" | "schemeFree" | "discountPct">) {
  const afterDiscount = q.costPrice * (1 - Math.min(Math.max(q.discountPct, 0), 100) / 100);
  const scheme = q.schemeBuy > 0 && q.schemeFree > 0 ? q.schemeBuy / (q.schemeBuy + q.schemeFree) : 1;
  return round(afterDiscount * scheme);
}

/** Effective cost minus the value of paying later. */
export function creditAdjustedCost(q: Pick<SupplierQuote, "costPrice" | "schemeBuy" | "schemeFree" | "discountPct" | "creditDays">) {
  const eff = effectiveCost(q);
  return round(eff * (1 - (CAPITAL_COST_PER_YEAR * Math.max(q.creditDays, 0)) / 365));
}

export interface QuoteAnalysis {
  quote: SupplierQuote;
  effectiveCost: number;
  creditAdjustedCost: number;
  marginRs: number;
  marginPct: number;
  /** Months of sales the minimum order represents (cash tied up). */
  moqMonths: number | null;
  warnings: string[];
}

export type Verdict = "star" | "keep" | "renegotiate" | "review" | "no-quotes";

export interface ProductAnalysis {
  product: Product;
  quotes: QuoteAnalysis[];
  best: QuoteAnalysis | null;
  verdict: Verdict;
  reason: string;
  monthlyProfit: number;
  /** ₹/month saved by buying from `best` instead of the costliest quote. */
  switchSaving: number;
  monthsOfStock: number | null;
  reorder: { needed: boolean; suggestedQty: number };
  expiry: { daysLeft: number | null; warning: boolean; expired: boolean };
}

export function analyzeQuote(product: Product, quote: SupplierQuote): QuoteAnalysis {
  const eff = effectiveCost(quote);
  const adj = creditAdjustedCost(quote);
  const marginRs = round(product.sellingPrice - eff);
  const marginPct = product.sellingPrice > 0 ? round((marginRs / product.sellingPrice) * 100, 1) : 0;
  const moqMonths = product.monthlySales > 0 && quote.minOrderQty > 0 ? round(quote.minOrderQty / product.monthlySales, 1) : null;
  const warnings: string[] = [];
  if (marginRs < 0) warnings.push("Selling below cost");
  if (moqMonths !== null && moqMonths > 3) warnings.push(`Minimum order is ${moqMonths} months of sales`);
  if (quote.schemeFree > 0) warnings.push(`Scheme only pays off when you buy ${quote.schemeBuy + quote.schemeFree} at a time`);
  return { quote, effectiveCost: eff, creditAdjustedCost: adj, marginRs, marginPct, moqMonths, warnings: warnings.filter((w, i) => i < 3) };
}

function daysUntil(date: string, today: Date) {
  const d = Date.parse(`${date}T00:00:00`);
  return Number.isNaN(d) ? null : Math.ceil((d - today.getTime()) / 86_400_000);
}

export function analyzeProduct(product: Product, quotes: SupplierQuote[], today = new Date()): ProductAnalysis {
  const analysed = quotes.filter((q) => q.productId === product.id).map((q) => analyzeQuote(product, q));
  // Best = lowest credit-adjusted cost, ignoring quotes whose MOQ ties up more than 6 months of sales.
  const usable = analysed.filter((a) => a.moqMonths === null || a.moqMonths <= 6);
  const pool = usable.length ? usable : analysed;
  const best = pool.reduce<QuoteAnalysis | null>((b, a) => (!b || a.creditAdjustedCost < b.creditAdjustedCost ? a : b), null);
  analysed.sort((a, b) => a.creditAdjustedCost - b.creditAdjustedCost);

  const monthlyProfit = best ? round(best.marginRs * product.monthlySales, 0) : 0;
  const worst = analysed.at(-1);
  const switchSaving = best && worst ? round((worst.effectiveCost - best.effectiveCost) * product.monthlySales, 0) : 0;
  const monthsOfStock = product.monthlySales > 0 ? round(product.stock / product.monthlySales, 1) : null;

  const daysLeft = product.expiryDate ? daysUntil(product.expiryDate, today) : null;
  const expiry = { daysLeft, warning: daysLeft !== null && daysLeft <= EXPIRY_WARNING_DAYS, expired: daysLeft !== null && daysLeft < 0 };

  const needed = product.stock <= product.reorderLevel;
  const target = Math.max(product.reorderLevel * 2, Math.ceil(product.monthlySales * 1.5));
  const suggestedQty = needed ? Math.max(target - product.stock, best?.quote.minOrderQty ?? 0) : 0;

  let verdict: Verdict;
  let reason: string;
  if (!best) {
    verdict = "no-quotes";
    reason = "Add at least one supplier quote to see the margin.";
  } else if (best.marginPct < LOW_MARGIN_PCT) {
    verdict = "renegotiate";
    reason = `Best margin is only ${best.marginPct}%. Ask for a scheme or longer credit, or raise the price.`;
  } else if (product.monthlySales < 5 && (monthsOfStock ?? 0) > 4) {
    verdict = "review";
    reason = `Sells ${product.monthlySales}/month with ${monthsOfStock} months of stock — cash is stuck on the shelf. Stop reordering or return it.`;
  } else if (best.marginPct >= TARGET_MARGIN_PCT && product.monthlySales >= 10) {
    verdict = "star";
    reason = `${best.marginPct}% margin and ${product.monthlySales} sold a month. Keep it visible and never run out.`;
  } else {
    verdict = "keep";
    reason = `${best.marginPct}% margin. Worth carrying; buy from ${best.quote.supplier}.`;
  }

  return { product, quotes: analysed, best, verdict, reason, monthlyProfit, switchSaving, monthsOfStock, reorder: { needed, suggestedQty }, expiry };
}

export interface StockSummary {
  products: number;
  monthlyProfit: number;
  potentialSaving: number;
  reorderCount: number;
  expiringCount: number;
  lowMarginCount: number;
  averageMarginPct: number | null;
}

export function summarize(analyses: ProductAnalysis[]): StockSummary {
  const withBest = analyses.filter((a) => a.best);
  const revenue = withBest.reduce((s, a) => s + a.product.sellingPrice * a.product.monthlySales, 0);
  const profit = withBest.reduce((s, a) => s + a.monthlyProfit, 0);
  return {
    products: analyses.length,
    monthlyProfit: round(profit, 0),
    potentialSaving: round(analyses.reduce((s, a) => s + a.switchSaving, 0), 0),
    reorderCount: analyses.filter((a) => a.reorder.needed).length,
    expiringCount: analyses.filter((a) => a.expiry.warning).length,
    lowMarginCount: analyses.filter((a) => a.verdict === "renegotiate").length,
    averageMarginPct: revenue > 0 ? round((profit / revenue) * 100, 1) : null,
  };
}

/** WhatsApp order message for a supplier. */
export function orderMessage(businessName: string, items: { product: Product; qty: number }[]) {
  return `Namaste! Order from ${businessName}:\n${items.map((i) => `• ${i.product.name} — ${i.qty} ${i.product.unit}${i.qty === 1 ? "" : "s"}`).join("\n")}\nPlease confirm price, scheme and delivery date. Thank you.`;
}
