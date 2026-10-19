/**
 * Per-business customer assistant.
 *
 * The business keeps a list of its customers or patients (consent recorded first) and sends
 * them tips, reminders, notes and — for clinics — prescriptions written by a registered
 * practitioner. Each customer gets a private portal link (`/c/<token>`) where they read those
 * messages and chat with the business's assistant. The assistant answers from the business
 * profile, the business's own rules and the messages this customer received; it never
 * diagnoses, changes a prescription or gives dosages beyond what was prescribed, and points to
 * emergency services when needed.
 *
 * Delivery is the portal link, shareable by WhatsApp/SMS from the business's phone, so no
 * messaging API is required. A WhatsApp Business API sender can be added behind `shareLinks`.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import type { AIRequestOverrides } from "@/lib/ai/config";
import { runAITask, runAIText } from "@/lib/ai/client";
import { summarizeBusiness } from "@/lib/ai/context";
import { isRegulatedHealth } from "@/lib/coworker/playbooks";
import { getRepository } from "@/lib/data";
import type { AssistantSettings, Customer, CustomerMessage, PrescriptionData, Workspace } from "@/lib/types";
import { tipDraftSchema, type TipDraft } from "./schemas";

export function newAccessToken() {
  return randomBytes(24).toString("base64url");
}

export function portalPath(customer: Pick<Customer, "accessToken">) {
  return `/c/${customer.accessToken}`;
}

/** Ready-made share links for the business to send from their own phone. */
export function shareLinks(customer: Customer, portalUrl: string, title: string, businessName: string) {
  const text = `${businessName}: ${title}\n${portalUrl}`;
  const digits = customer.phone.replace(/\D/g, "");
  const phone = digits.length === 10 ? `91${digits}` : digits; // Indian numbers without country code
  return {
    whatsapp: `https://wa.me/${phone}?text=${encodeURIComponent(text)}`,
    sms: phone ? `sms:+${phone}?body=${encodeURIComponent(text)}` : null,
    email: customer.email ? `mailto:${customer.email}?subject=${encodeURIComponent(`${businessName}: ${title}`)}&body=${encodeURIComponent(text)}` : null,
  };
}

export function assistantName(settings: AssistantSettings, workspace: Workspace) {
  return settings.name.trim() || `${workspace.name} Assistant`;
}

export function assistantGreeting(settings: AssistantSettings, workspace: Workspace, customer: Customer) {
  const first = customer.name.split(" ")[0];
  return settings.greeting.trim() || `Hi ${first}! I'm the ${assistantName(settings, workspace)}. I can explain the advice and messages ${workspace.name} sent you, and answer general questions. For anything urgent, please call the ${isRegulatedHealth(workspace.industry) ? "clinic" : "business"} directly.`;
}

/* ---------------------------------- safety ---------------------------------- */

const EMERGENCY =
  /\b(chest pain|can'?t breathe|cannot breathe|breathless|unconscious|faint(ed|ing)?|seizure|heavy bleeding|bleeding (a lot|heavily|won'?t stop)|suicid|kill myself|overdose|poison|stroke|severe (pain|swelling|allergic)|swelling.*(throat|face)|anaphyla)/i;

export function isEmergency(text: string) {
  return EMERGENCY.test(text);
}

export const EMERGENCY_REPLY =
  "This sounds urgent. Please call **112** (national emergency) or **108** (ambulance) now, or go to the nearest emergency department. If you are thinking about harming yourself, call **Tele-MANAS 14416**. Then let the clinic know.";

/* ---------------------------------- tips ---------------------------------- */

function formatPrescription(p: PrescriptionData) {
  return `${p.diagnosis ? `Diagnosis: ${p.diagnosis}. ` : ""}${p.items.map((i) => `${i.medicine} — ${[i.dose, i.frequency, i.duration].filter(Boolean).join(", ")}${i.instructions ? ` (${i.instructions})` : ""}`).join("; ")}${p.advice ? `. Advice: ${p.advice}` : ""}${p.followUp ? `. Follow-up: ${p.followUp}` : ""}. Prescribed by ${p.doctorName} (Reg. ${p.registrationNumber}).`;
}

export function describeMessage(m: CustomerMessage) {
  const body = m.kind === "prescription" ? `${m.body} ${formatPrescription(m.data as unknown as PrescriptionData)}` : m.body;
  return `[${m.createdAt.slice(0, 10)} · ${m.kind} from ${m.sender}] ${m.title ? `${m.title}: ` : ""}${body}`;
}

/** Drafts a tip or reminder for the business to review before sending. */
export async function draftCustomerTip(workspace: Workspace, topic: string, customer: Customer | null, kind: "tip" | "reminder", overrides?: AIRequestOverrides) {
  const health = isRegulatedHealth(workspace.industry);
  return runAITask<TipDraft>({
    task: "customers.tip",
    schema: tipDraftSchema,
    overrides,
    temperature: 0.6,
    maxTokens: 700,
    messages: [
      {
        role: "system",
        content: `You write short, warm, practical ${kind}s that a local business in India sends to its own ${health ? "patients" : "customers"} on WhatsApp. Simple words, Indian context (local foods, routines), 60–140 words, at most 2 emoji. ${health ? "General wellness and lifestyle guidance only: no diagnosis, no medicines or doses, no promises of cure; end by inviting them to contact the clinic with questions." : "No false claims or invented offers."} Write in ${workspace.brand.language}.`,
      },
      {
        role: "user",
        content: [
          `TOPIC: ${topic}`,
          customer ? `FOR: ${customer.name.split(" ")[0]}. What the business knows (do not repeat sensitive details verbatim): ${customer.notes || "nothing specific"}` : "FOR: all customers (general).",
          `BUSINESS:\n${summarizeBusiness(workspace)}`,
          'Return JSON only: {"title":"short title","body":"the message"}',
        ].join("\n"),
      },
    ],
    mock: () => mockTip(workspace, topic, customer, kind),
  });
}

export function mockTip(workspace: Workspace, topic: string, customer: Customer | null, kind: "tip" | "reminder"): TipDraft {
  const name = customer ? `Hi ${customer.name.split(" ")[0]}, ` : "Hi, ";
  const t = topic.trim().replace(/[.?!]+$/, "");
  const health = isRegulatedHealth(workspace.industry);
  const morning = /morning|breakfast|eat|diet|food/i.test(t);
  const body = kind === "reminder"
    ? `${name}a friendly reminder from ${workspace.name}: ${t}. Reply here if you need to change the time. See you soon!`
    : morning
      ? `${name}a simple way to start your day well: a glass of water when you wake up, then a breakfast with protein and fibre, such as vegetable poha or upma with peanuts, moong dal chilla, or curd with fruit and soaked almonds. Go easy on sugary biscuits and very sweet chai. Small, steady habits work best.${health ? ` If you have a condition such as diabetes, follow the plan your doctor gave you and ask us anything.` : ""} — ${workspace.name}`
      : `${name}a quick tip from ${workspace.name} on "${t}": keep it simple and consistent, a little every day beats a lot once a week. ${health ? "Everyone is different, so message us if you have questions about your own situation." : "Message us anytime if you have questions."}`;
  return tipDraftSchema.parse({ title: kind === "reminder" ? `Reminder: ${t}`.slice(0, 140) : (morning ? "A better start to your morning" : t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 140), body });
}

/* ---------------------------------- assistant ---------------------------------- */

export interface AssistantTurn {
  reply: string;
  escalated: boolean;
  mock: boolean;
}

/** Answers a customer in their portal. Persists both the question and the reply. */
export async function answerCustomer(customer: Customer, question: string, overrides?: AIRequestOverrides): Promise<AssistantTurn> {
  const repo = await getRepository();
  const workspace = await repo.getWorkspace(customer.workspaceId);
  if (!workspace) throw new Error("Business not found");
  const settings = await repo.getAssistantSettings(workspace.id);
  const history = await repo.listCustomerMessages(workspace.id, customer.id, { limit: 60 });
  await repo.addCustomerMessage(workspace.id, customer.id, { kind: "chat", sender: "customer", title: "", body: question, data: {} });

  if (isEmergency(question)) {
    await repo.addCustomerMessage(workspace.id, customer.id, { kind: "chat", sender: "assistant", title: "", body: EMERGENCY_REPLY, data: { escalated: true } });
    return { reply: EMERGENCY_REPLY, escalated: true, mock: false };
  }

  const health = isRegulatedHealth(workspace.industry);
  const sent = history.filter((m) => m.sender === "business");
  const chat = history.filter((m) => m.kind === "chat").slice(-10);
  const result = await runAIText({
    task: "customers.assistant",
    overrides,
    temperature: 0.3,
    maxTokens: 600,
    messages: [
      {
        role: "system",
        content: [
          `You are ${assistantName(settings, workspace)}, the assistant of ${workspace.name}, chatting with their ${health ? "patient" : "customer"} ${customer.name.split(" ")[0]} in a private portal.`,
          "Rules:",
          "- Be warm, brief (under 120 words) and practical. Reply in the customer's language when they write in Hindi or Hinglish.",
          "- Ground answers in the messages the business sent this customer and the business information below. If something is not covered, say you'll pass it to the team and suggest contacting the business.",
          health
            ? "- You are not a doctor. Never diagnose, never suggest new medicines, never change or extend doses, timing or duration. You may restate exactly what the prescription says. For side effects, worsening symptoms or doubts about medicines, tell them to contact the clinic. Lifestyle and diet tips must be general."
            : "- Never invent prices, offers, stock or availability.",
          "- If they describe an emergency, tell them to call 112 or 108 immediately.",
          settings.instructions ? `- Business's own rules: ${settings.instructions}` : "",
          "",
          `BUSINESS:\n${summarizeBusiness(workspace)}`,
          `\nMESSAGES FROM ${workspace.name.toUpperCase()} TO THIS CUSTOMER (newest last):\n${sent.slice(-15).map(describeMessage).join("\n") || "none yet"}`,
        ]
          .filter(Boolean)
          .join("\n"),
      },
      ...chat.map((m) => ({ role: m.sender === "customer" ? ("user" as const) : ("assistant" as const), content: m.body })),
      { role: "user", content: question },
    ],
    mock: () => mockAssistantReply(workspace, customer, sent, question),
  });

  const reply = result.data.trim();
  await repo.addCustomerMessage(workspace.id, customer.id, { kind: "chat", sender: "assistant", title: "", body: reply, data: { provider: result.meta.provider } });
  return { reply, escalated: false, mock: result.meta.mock };
}

export function mockAssistantReply(workspace: Workspace, customer: Customer, sent: CustomerMessage[], question: string): string {
  const q = question.toLowerCase();
  const rx = [...sent].reverse().find((m) => m.kind === "prescription");
  const tip = [...sent].reverse().find((m) => m.kind === "tip");
  const first = customer.name.split(" ")[0];
  if (rx && /prescri|medicine|tablet|dose|mouthwash|how (much|often)|when (do|should) i take/.test(q)) {
    const p = rx.data as unknown as PrescriptionData;
    return `Here is exactly what ${p.doctorName} prescribed for you, ${first}:\n\n${p.items.map((i) => `- **${i.medicine}**: ${[i.dose, i.frequency, i.duration].filter((x) => x && x !== "-").join(", ")}${i.instructions ? `. ${i.instructions}` : ""}`).join("\n")}${p.followUp ? `\n\nFollow-up: ${p.followUp}.` : ""}\n\nPlease don't change the dose or stop early without asking the clinic. If you notice side effects, contact ${workspace.name} directly.`;
  }
  if (/eat|food|breakfast|diet|morning|drink/.test(q)) {
    return `${tip ? `${workspace.name} sent you this tip: "${tip.title}". ` : ""}A good general start to the day is water when you wake up and a breakfast with protein and fibre (poha or upma with peanuts, moong dal chilla, curd with fruit) and less sugar. ${isRegulatedHealth(workspace.industry) ? "If you have a specific condition, follow your doctor's plan, and I can pass any question to the team." : ""}`;
  }
  if (/appointment|book|time|open|hours|visit|follow.?up/.test(q)) {
    return `I'll let the ${workspace.name} team know you'd like to book or change a visit, ${first}. They'll reply here. For the fastest response, you can also call or WhatsApp the ${isRegulatedHealth(workspace.industry) ? "clinic" : "business"} directly.`;
  }
  return `Thanks for your message, ${first}. I've shared it with the ${workspace.name} team and they'll reply here. ${rx ? "You can ask me about the prescription they sent you, too." : ""}`.trim();
}
