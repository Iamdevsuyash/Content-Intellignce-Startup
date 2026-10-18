import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);

export const customerCreateSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(120),
  phone: text(30).default(""),
  email: z.union([z.literal(""), z.string().trim().email("Invalid email")]).default(""),
  notes: text(1000).default(""),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  /** Must be true: the business confirms the customer agreed (DPDP Act 2023). */
  consent: z.literal(true, { message: "Record the customer's consent before adding them" }),
  consentNote: text(300).default(""),
});
export type CustomerCreate = z.infer<typeof customerCreateSchema>;

export const customerPatchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: text(30).optional(),
  email: z.union([z.literal(""), z.string().trim().email()]).optional(),
  notes: text(1000).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  /** false withdraws consent: no further messages can be sent. */
  consent: z.boolean().optional(),
  consentNote: text(300).optional(),
});

export const prescriptionItemSchema = z.object({
  medicine: z.string().trim().min(2).max(160),
  dose: text(80).default(""),
  frequency: text(120).default(""),
  duration: text(80).default(""),
  instructions: text(300).default(""),
});

export const prescriptionSchema = z.object({
  doctorName: z.string().trim().min(3, "Doctor's name is required").max(120),
  registrationNumber: z.string().trim().min(3, "Registration number is required on prescriptions").max(60),
  diagnosis: text(300).default(""),
  items: z.array(prescriptionItemSchema).min(1, "Add at least one item").max(20),
  advice: text(1000).default(""),
  followUp: text(200).default(""),
});

export const sendMessageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("prescription"), title: text(140).default("Your prescription"), body: text(2000).default(""), prescription: prescriptionSchema }),
  z.object({ kind: z.enum(["tip", "reminder", "note"]), title: z.string().trim().min(2).max(140), body: z.string().trim().min(5).max(4000) }),
]);
export type SendMessage = z.infer<typeof sendMessageSchema>;

export const tipDraftRequestSchema = z.object({
  topic: z.string().trim().min(3).max(200),
  /** Personalise for this customer (uses their notes); omit for a general tip. */
  customerId: z.string().optional(),
  kind: z.enum(["tip", "reminder"]).default("tip"),
});

export const tipDraftSchema = z.object({
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(20).max(1500),
});
export type TipDraft = z.infer<typeof tipDraftSchema>;

export const broadcastSchema = z.object({
  kind: z.enum(["tip", "reminder", "note"]),
  title: z.string().trim().min(2).max(140),
  body: z.string().trim().min(5).max(4000),
  /** Omit to send to every consented customer. */
  customerIds: z.array(z.string()).max(500).optional(),
  tag: z.string().trim().max(40).optional(),
});

export const assistantSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  name: text(60).optional(),
  greeting: text(400).optional(),
  instructions: text(2000).optional(),
});

export const portalChatSchema = z.object({ message: z.string().trim().min(1).max(1000) });
