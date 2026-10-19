"use client";

import { AlertTriangle, ChevronDown, Loader2, MessageCircle, Plus, Trash2 } from "lucide-react";
import { Fragment, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { orderMessage, type ProductAnalysis, type StockSummary, type Verdict } from "@/lib/stock/margins";
import { cn } from "@/lib/utils";

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const VERDICT: Record<Verdict, { label: string; tone: string }> = {
  star: { label: "Star", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  keep: { label: "Keep", tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  renegotiate: { label: "Low margin", tone: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
  review: { label: "Slow mover", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  "no-quotes": { label: "Add quote", tone: "bg-muted text-muted-foreground" },
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const json = (await res.json()) as { data?: T; error?: string };
  if (!res.ok || json.data === undefined) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

export function StockView({ businessName }: { businessName: string }) {
  const [data, setData] = useState<{ analyses: ProductAnalysis[]; summary: StockSummary } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => api<{ analyses: ProductAnalysis[]; summary: StockSummary }>("/api/stock").then(setData), []);
  useEffect(() => {
    api<{ analyses: ProductAnalysis[]; summary: StockSummary }>("/api/stock")
      .then(setData)
      .catch((e) => toast.error(e instanceof Error ? e.message : "Could not load stock"));
  }, []);

  if (!data)
    return (
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        <Loader2 className="size-4 animate-spin" /> Loading…
      </div>
    );
  const { analyses, summary } = data;
  const reorder = analyses.filter((a) => a.reorder.needed && a.best);

  const orderBySupplier = () => {
    const groups = new Map<string, { phone: string; items: { product: ProductAnalysis["product"]; qty: number }[] }>();
    for (const a of reorder) {
      const s = a.best!.quote;
      const g = groups.get(s.supplier) ?? { phone: s.phone, items: [] };
      g.items.push({ product: a.product, qty: a.reorder.suggestedQty });
      groups.set(s.supplier, g);
    }
    return [...groups.entries()];
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Profit per month" value={inr(summary.monthlyProfit)} sub={summary.averageMarginPct !== null ? `${summary.averageMarginPct}% average margin` : "Add sales to see"} />
        <Tile label="You could save" value={`${inr(summary.potentialSaving)}/mo`} sub="by buying each item from its best supplier" accent={summary.potentialSaving > 0} />
        <Tile label="Reorder now" value={String(summary.reorderCount)} sub="items at or below reorder level" warn={summary.reorderCount > 0} />
        <Tile label="Expiring ≤ 60 days" value={String(summary.expiringCount)} sub={`${summary.lowMarginCount} low-margin items`} warn={summary.expiringCount > 0} />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setAdding(true)} className="gap-1.5">
          <Plus className="size-4" /> Add item
        </Button>
        {reorder.length > 0 &&
          orderBySupplier().map(([supplier, g]) => {
            const text = orderMessage(businessName, g.items);
            const digits = g.phone.replace(/\D/g, "");
            const href = `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(text)}`;
            return (
              <Button key={supplier} variant="outline" className="gap-1.5" asChild>
                <a href={href} target="_blank" rel="noreferrer noopener">
                  <MessageCircle className="size-4" /> Order {g.items.length} from {supplier}
                </a>
              </Button>
            );
          })}
      </div>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground bg-muted/40 text-left text-xs">
              <tr>
                <th className="px-3 py-2 font-medium">Item</th>
                <th className="px-3 py-2 font-medium">You sell at</th>
                <th className="px-3 py-2 font-medium">Best buy</th>
                <th className="px-3 py-2 font-medium">True margin</th>
                <th className="px-3 py-2 font-medium">Profit/mo</th>
                <th className="px-3 py-2 font-medium">Stock</th>
                <th className="px-3 py-2 font-medium">Verdict</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {analyses.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-muted-foreground px-3 py-6 text-center">
                    Add the items you sell and the wholesalers&apos; prices to see your real margins.
                  </td>
                </tr>
              )}
              {analyses.map((a) => (
                <Fragment key={a.product.id}>
                  <tr className="hover:bg-muted/30 cursor-pointer border-t" onClick={() => setOpen(open === a.product.id ? null : a.product.id)}>
                    <td className="px-3 py-2.5">
                      <span className="font-medium">{a.product.name}</span>
                      <span className="text-muted-foreground block text-xs">{a.product.category}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      {inr(a.product.sellingPrice)}
                      {a.product.sellingPrice < a.product.mrp && <span className="text-muted-foreground block text-xs">MRP {inr(a.product.mrp)}</span>}
                    </td>
                    <td className="px-3 py-2.5">
                      {a.best ? (
                        <>
                          {inr(a.best.effectiveCost)}
                          <span className="text-muted-foreground block max-w-[160px] truncate text-xs">{a.best.quote.supplier}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={cn("px-3 py-2.5 font-medium", a.best && a.best.marginPct < 12 && "text-rose-600")}>{a.best ? `${a.best.marginPct}%` : "—"}</td>
                    <td className="px-3 py-2.5">{a.best ? inr(a.monthlyProfit) : "—"}</td>
                    <td className="px-3 py-2.5">
                      <span className={cn(a.reorder.needed && "font-medium text-amber-600")}>{a.product.stock}</span>
                      {a.reorder.needed && <span className="block text-xs text-amber-600">Reorder {a.reorder.suggestedQty}</span>}
                      {a.expiry.warning && (
                        <span className={cn("flex items-center gap-1 text-xs", a.expiry.expired ? "text-rose-600" : "text-amber-600")}>
                          <AlertTriangle className="size-3" /> {a.expiry.expired ? "Expired" : `Expires in ${a.expiry.daysLeft}d`}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", VERDICT[a.verdict].tone)}>{VERDICT[a.verdict].label}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <ChevronDown className={cn("text-muted-foreground size-4 transition-transform", open === a.product.id && "rotate-180")} />
                    </td>
                  </tr>
                  {open === a.product.id && (
                    <tr className="bg-muted/20 border-t">
                      <td colSpan={8} className="px-3 py-3">
                        <ProductDetail a={a} onChanged={load} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <AddProductDialog open={adding} onOpenChange={setAdding} onCreated={load} />
    </div>
  );
}

function Tile({ label, value, sub, accent, warn }: { label: string; value: string; sub: string; accent?: boolean; warn?: boolean }) {
  return (
    <Card className="gap-1 p-4">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className={cn("text-2xl font-semibold", accent && "text-emerald-600", warn && "text-amber-600")}>{value}</span>
      <span className="text-muted-foreground text-xs">{sub}</span>
    </Card>
  );
}

function ProductDetail({ a, onChanged }: { a: ProductAnalysis; onChanged: () => Promise<unknown> }) {
  const [q, setQ] = useState({ supplier: "", phone: "", costPrice: "", schemeBuy: "", schemeFree: "", discountPct: "", creditDays: "", minOrderQty: "" });
  const [stock, setStock] = useState(String(a.product.stock));
  const [sales, setSales] = useState(String(a.product.monthlySales));
  const [busy, setBusy] = useState(false);
  const n = (v: string) => (v.trim() === "" ? 0 : Number(v));

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(msg);
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm">{a.reason}</p>
      {a.switchSaving > 0 && (
        <p className="text-sm text-emerald-700 dark:text-emerald-300">Buying from {a.best!.quote.supplier} instead of the costliest quote saves {inr(a.switchSaving)} a month.</p>
      )}
      {a.quotes.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted-foreground text-left">
              <tr>
                <th className="py-1 pr-3 font-medium">Supplier</th>
                <th className="py-1 pr-3 font-medium">Invoice</th>
                <th className="py-1 pr-3 font-medium">Scheme / disc.</th>
                <th className="py-1 pr-3 font-medium">Credit</th>
                <th className="py-1 pr-3 font-medium">Real cost</th>
                <th className="py-1 pr-3 font-medium">Margin</th>
                <th className="py-1 pr-3 font-medium">Notes</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {a.quotes.map((x) => (
                <tr key={x.quote.id} className={cn("border-t", a.best?.quote.id === x.quote.id && "bg-emerald-500/5 font-medium")}>
                  <td className="py-1.5 pr-3">
                    {x.quote.supplier} {a.best?.quote.id === x.quote.id && <Badge className="ml-1 h-4 px-1 text-[9px]">Best</Badge>}
                  </td>
                  <td className="py-1.5 pr-3">{inr(x.quote.costPrice)}</td>
                  <td className="py-1.5 pr-3">
                    {x.quote.schemeFree ? `${x.quote.schemeBuy}+${x.quote.schemeFree}` : "—"}
                    {x.quote.discountPct ? ` · ${x.quote.discountPct}%` : ""}
                  </td>
                  <td className="py-1.5 pr-3">{x.quote.creditDays ? `${x.quote.creditDays} days` : "Cash"}</td>
                  <td className="py-1.5 pr-3">{inr(x.effectiveCost)}</td>
                  <td className="py-1.5 pr-3">{x.marginPct}%</td>
                  <td className="text-muted-foreground py-1.5 pr-3">{[...x.warnings, x.quote.notes].filter(Boolean).join(" · ")}</td>
                  <td className="py-1.5">
                    <button aria-label="Delete quote" onClick={() => run(() => api(`/api/stock/${a.product.id}?quote=${x.quote.id}`, { method: "DELETE" }), "Quote removed")}>
                      <Trash2 className="text-muted-foreground size-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 md:grid-cols-8">
        <Input className="col-span-2" placeholder="Wholesaler" value={q.supplier} onChange={(e) => setQ({ ...q, supplier: e.target.value })} />
        <Input placeholder="Price ₹" inputMode="decimal" value={q.costPrice} onChange={(e) => setQ({ ...q, costPrice: e.target.value })} />
        <Input placeholder="Buy" inputMode="numeric" value={q.schemeBuy} onChange={(e) => setQ({ ...q, schemeBuy: e.target.value })} />
        <Input placeholder="+ Free" inputMode="numeric" value={q.schemeFree} onChange={(e) => setQ({ ...q, schemeFree: e.target.value })} />
        <Input placeholder="Disc %" inputMode="decimal" value={q.discountPct} onChange={(e) => setQ({ ...q, discountPct: e.target.value })} />
        <Input placeholder="Credit days" inputMode="numeric" value={q.creditDays} onChange={(e) => setQ({ ...q, creditDays: e.target.value })} />
        <Button
          disabled={busy || q.supplier.trim().length < 2 || !(n(q.costPrice) > 0)}
          onClick={() =>
            run(
              () =>
                api(`/api/stock/${a.product.id}`, {
                  method: "POST",
                  body: JSON.stringify({ supplier: q.supplier, phone: q.phone, costPrice: n(q.costPrice), schemeBuy: n(q.schemeBuy), schemeFree: n(q.schemeFree), discountPct: n(q.discountPct), creditDays: n(q.creditDays), minOrderQty: n(q.minOrderQty) }),
                }).then(() => setQ({ supplier: "", phone: "", costPrice: "", schemeBuy: "", schemeFree: "", discountPct: "", creditDays: "", minOrderQty: "" })),
              "Quote added",
            )
          }
        >
          Add quote
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label className="text-xs">In stock</Label>
          <Input className="w-24" inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Sold / month</Label>
          <Input className="w-24" inputMode="numeric" value={sales} onChange={(e) => setSales(e.target.value)} />
        </div>
        <Button variant="outline" disabled={busy} onClick={() => run(() => api(`/api/stock/${a.product.id}`, { method: "PATCH", body: JSON.stringify({ stock: n(stock), monthlySales: n(sales) }) }), "Updated")}>
          Save
        </Button>
        <Button
          variant="ghost"
          className="ml-auto gap-1"
          disabled={busy}
          onClick={() => {
            if (confirm(`Remove ${a.product.name}?`)) run(() => api(`/api/stock/${a.product.id}`, { method: "DELETE" }), "Item removed");
          }}
        >
          <Trash2 className="size-3.5" /> Remove item
        </Button>
      </div>
    </div>
  );
}

function AddProductDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: () => Promise<unknown> }) {
  const empty = { name: "", category: "", unit: "unit", mrp: "", sellingPrice: "", stock: "", reorderLevel: "", monthlySales: "", expiryDate: "" };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const n = (v: string) => (v.trim() === "" ? 0 : Number(v));
  const submit = async () => {
    setBusy(true);
    try {
      await api("/api/stock", {
        method: "POST",
        body: JSON.stringify({ name: f.name, category: f.category, unit: f.unit || "unit", mrp: n(f.mrp), sellingPrice: n(f.sellingPrice || f.mrp), stock: n(f.stock), reorderLevel: n(f.reorderLevel), monthlySales: n(f.monthlySales), expiryDate: f.expiryDate || null }),
      });
      toast.success("Item added — now add wholesaler quotes");
      setF(empty);
      onOpenChange(false);
      await onCreated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add");
    } finally {
      setBusy(false);
    }
  };
  const field = (k: keyof typeof empty, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} />
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add item</DialogTitle>
          <DialogDescription>Then add each wholesaler&apos;s price, scheme and credit to compare.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">{field("name", "Name", { placeholder: "e.g. Sensitivity toothpaste 70 g" })}</div>
          {field("category", "Category")}
          {field("unit", "Unit (pack, strip, kg)")}
          {field("mrp", "MRP ₹", { inputMode: "decimal" })}
          {field("sellingPrice", "You sell at ₹ (blank = MRP)", { inputMode: "decimal" })}
          {field("stock", "In stock", { inputMode: "numeric" })}
          {field("reorderLevel", "Reorder at", { inputMode: "numeric" })}
          {field("monthlySales", "Sold per month", { inputMode: "numeric" })}
          {field("expiryDate", "Nearest expiry", { type: "date" })}
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={busy || f.name.trim().length < 2 || !(n(f.mrp) > 0)}>
            {busy && <Loader2 className="size-4 animate-spin" />} Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
