import { z } from "zod";

const money = z.number().min(0).max(10_000_000);
const count = z.number().int().min(0).max(10_000_000);

export const productSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().max(60).default(""),
  unit: z.string().trim().min(1).max(20).default("unit"),
  mrp: money,
  sellingPrice: money,
  stock: count.default(0),
  reorderLevel: count.default(0),
  monthlySales: count.default(0),
  expiryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
});

export const productPatchSchema = productSchema.partial();

export const quoteSchema = z.object({
  id: z.string().optional(),
  supplier: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).default(""),
  costPrice: money,
  schemeBuy: count.default(0),
  schemeFree: count.default(0),
  discountPct: z.number().min(0).max(100).default(0),
  creditDays: z.number().int().min(0).max(365).default(0),
  minOrderQty: count.default(0),
  notes: z.string().trim().max(300).default(""),
});

