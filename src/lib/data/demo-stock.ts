import type { Appointment, Product, SupplierQuote } from "@/lib/types";

/** Counter stock and wholesaler quotes for the SmileCare demo. Fictional suppliers and prices. */
export function demoStock(workspaceId: string): { products: Product[]; quotes: SupplierQuote[] } {
  const now = new Date();
  const iso = now.toISOString();
  const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10);
  const p = (id: string, name: string, category: string, unit: string, mrp: number, sellingPrice: number, stock: number, reorderLevel: number, monthlySales: number, expiryDate: string | null): Product => ({
    id,
    workspaceId,
    name,
    category,
    unit,
    mrp,
    sellingPrice,
    stock,
    reorderLevel,
    monthlySales,
    expiryDate,
    createdAt: iso,
    updatedAt: iso,
  });
  const products = [
    p("prod_demo_paste", "Sensitivity toothpaste 70 g", "Oral care", "tube", 145, 145, 18, 10, 40, inDays(420)),
    p("prod_demo_ida", "Interdental brushes (pack of 6)", "Oral care", "pack", 199, 189, 6, 8, 22, null),
    p("prod_demo_chx", "Chlorhexidine mouthwash 150 ml", "Post-procedure", "bottle", 120, 120, 24, 10, 30, inDays(38)),
    p("prod_demo_case", "Aligner case + cleaning crystals", "Orthodontic", "kit", 499, 449, 9, 5, 6, null),
    p("prod_demo_kids", "Kids' toothbrush + fluoride paste kit", "Paediatric", "kit", 180, 170, 30, 10, 4, inDays(300)),
  ];
  const q = (id: string, productId: string, supplier: string, costPrice: number, schemeBuy: number, schemeFree: number, discountPct: number, creditDays: number, minOrderQty: number, notes = ""): SupplierQuote => ({
    id,
    workspaceId,
    productId,
    supplier,
    phone: "",
    costPrice,
    schemeBuy,
    schemeFree,
    discountPct,
    creditDays,
    minOrderQty,
    notes,
    updatedAt: iso,
  });
  const quotes = [
    q("quote_demo_1", "prod_demo_paste", "Shiv Medical Agencies", 112, 0, 0, 0, 15, 12),
    q("quote_demo_2", "prod_demo_paste", "Kashi Pharma Distributors", 118, 10, 1, 2, 30, 20, "Scheme valid till month end"),
    q("quote_demo_3", "prod_demo_paste", "DentSupply Online", 105, 0, 0, 0, 0, 48, "Prepaid, ships in 4 days"),
    q("quote_demo_4", "prod_demo_ida", "Shiv Medical Agencies", 150, 0, 0, 0, 15, 6),
    q("quote_demo_5", "prod_demo_ida", "DentSupply Online", 128, 0, 0, 0, 0, 24),
    q("quote_demo_6", "prod_demo_chx", "Kashi Pharma Distributors", 84, 12, 2, 0, 30, 12),
    q("quote_demo_7", "prod_demo_chx", "Shiv Medical Agencies", 88, 0, 0, 3, 15, 10),
    q("quote_demo_8", "prod_demo_case", "OrthoKart", 260, 0, 0, 5, 0, 10),
    q("quote_demo_9", "prod_demo_kids", "Kashi Pharma Distributors", 158, 0, 0, 0, 30, 24, "Slow mover — consider returning"),
  ];
  return { products, quotes };
}

/** Today's and recent appointments for the demo patients. */
export function demoAppointments(workspaceId: string): Appointment[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const at = (dayOffset: number, h: number, m = 0) => new Date(today.getTime() + dayOffset * 86_400_000 + (h * 60 + m) * 60_000).toISOString();
  const date = (n: number) => new Date(today.getTime() + n * 86_400_000).toISOString().slice(0, 10);
  const iso = new Date().toISOString();
  const a = (id: string, customerId: string, startsAt: string, service: string, status: Appointment["status"], followUpOn: string | null = null, remindedAt: string | null = null): Appointment => ({
    id,
    workspaceId,
    customerId,
    startsAt,
    durationMin: 30,
    service,
    status,
    remindedAt,
    followUpOn,
    notes: "",
    createdAt: iso,
    updatedAt: iso,
  });
  return [
    a("appt_demo_1", "cust_demo_priya", at(-14, 11), "Scaling & gum check", "completed", date(-1)),
    a("appt_demo_2", "cust_demo_arjun", at(-7, 17), "Aligner review", "no-show"),
    a("appt_demo_3", "cust_demo_priya", at(-1, 11, 30), "Gum review", "completed", date(3), iso),
    a("appt_demo_4", "cust_demo_arjun", at(0, 18), "Aligner set 7 fitting", "booked"),
    a("appt_demo_5", "cust_demo_arjun", at(2, 17, 30), "Aligner review", "booked"),
  ];
}
