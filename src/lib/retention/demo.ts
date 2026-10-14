import { addDays, localDate, zonedToUtc } from "./dates";
import { normalizePhone } from "./phone";
import type { MemoryRetentionStore } from "./memory-store";
import { validateContactInput } from "./validate";

/**
 * A few made-up patients for the demo workspace, with dates relative to today so the daily list
 * is never empty. Numbers are the reserved 555 range, not real people.
 */
export async function seedDemoContacts(store: MemoryRetentionStore, workspaceId: string, timeZone: string, now = new Date()) {
  const today = localDate(now, timeZone);
  const tomorrow = addDays(today, 1);
  const rows = [
    { name: "Anita Rao", phone: "98765 55501", language: "en", treatment: "Skin consultation", appointmentAt: zonedToUtc(tomorrow, 11, 30, timeZone).toISOString(), consent: "confirmed" },
    { name: "Rohan Gupta", phone: "98765 55502", language: "hi", treatment: "Acne treatment", followUpOn: addDays(today, -2), lastVisitOn: addDays(today, -16), consent: "confirmed" },
    { name: "Meera Iyer", phone: "98765 55503", language: "en", treatment: "Hair PRP course", followUpOn: today, lastVisitOn: addDays(today, -28), consent: "confirmed" },
    { name: "Sunita Verma", phone: "98765 55504", language: "hi", treatment: "Dental check-up", lastVisitOn: addDays(today, -190), recallAfterDays: 180, consent: "confirmed" },
    { name: "Karan Malhotra", phone: "98765 55505", language: "en", treatment: "Teeth cleaning", lastVisitOn: addDays(today, -40), recallAfterDays: 180, consent: "unknown" },
    { name: "Farah Khan", phone: "98765 55506", language: "en", treatment: "Skin consultation", followUpOn: addDays(today, -5), consent: "confirmed", optedOut: true },
  ] as const;
  for (const row of rows) {
    const { optedOut, ...input } = row as typeof row & { optedOut?: boolean };
    const result = validateContactInput(input);
    if (!result.ok || !normalizePhone(input.phone)) continue;
    const contact = await store.createContact(workspaceId, result.value, "en");
    if (optedOut) await store.updateContact(workspaceId, contact.id, { optedOut: true });
  }
}
