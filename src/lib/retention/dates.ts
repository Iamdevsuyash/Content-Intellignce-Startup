/** Calendar-date helpers. Dates are "YYYY-MM-DD" strings in the workspace's timezone. */

const DAY_MS = 86_400_000;

/** The local calendar date of `at` in `timeZone`. */
export function localDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** `date` plus `days` calendar days. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/**
 * Parses the date formats people type into a spreadsheet: 2026-10-14, 14/10/2026, 14-10-2026,
 * 14.10.26. Day first, as in India. Returns null when it is not a real date.
 */
export function parseFlexibleDate(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (isIsoDate(s)) return s;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const iso = `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}

/** Offset of `timeZone` from UTC at the instant `at`, in minutes (east positive). */
function zoneOffsetMinutes(at: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return Math.round((asUtc - at.getTime()) / 60_000);
}

/** The instant at which a wall-clock time ("YYYY-MM-DD", hour, minute) occurs in `timeZone`. */
export function zonedToUtc(date: string, hour: number, minute: number, timeZone: string): Date {
  const guess = new Date(Date.parse(`${date}T00:00:00Z`) + (hour * 60 + minute) * 60_000);
  // Two passes settle the offset across a daylight-saving change.
  let result = new Date(guess.getTime() - zoneOffsetMinutes(guess, timeZone) * 60_000);
  result = new Date(guess.getTime() - zoneOffsetMinutes(result, timeZone) * 60_000);
  return result;
}

/** Parses "16:30", "4:30 pm", "4pm" into hour and minute, or null. */
export function parseClock(input: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(input.trim());
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  const meridiem = m[3]?.toLowerCase();
  if (minute > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem === "pm" && hour < 12) hour += 12;
    if (meridiem === "am" && hour === 12) hour = 0;
  } else if (hour > 23) {
    return null;
  }
  return { hour, minute };
}

/**
 * Parses a spreadsheet appointment cell: a date, optionally followed by a time ("14/10/2026 4:30 PM",
 * "2026-10-14 16:30"). A date alone means 10:00, which the owner can change before sending.
 */
export function parseAppointment(input: string, timeZone: string): Date | null {
  const s = input.trim();
  if (!s) return null;
  const [datePart, ...rest] = s.split(/[T\s]+/);
  const date = parseFlexibleDate(datePart);
  if (!date) return null;
  const clock = rest.length ? parseClock(rest.join(" ")) : { hour: 10, minute: 0 };
  if (!clock) return null;
  return zonedToUtc(date, clock.hour, clock.minute, timeZone);
}

/** The value of a `datetime-local` input ("YYYY-MM-DDTHH:mm") for an instant, shown in `timeZone`. */
export function toLocalInput(at: string | Date, timeZone: string): string {
  const d = typeof at === "string" ? new Date(at) : at;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).format(d);
  return `${localDate(d, timeZone)}T${time}`;
}

/** The instant for a `datetime-local` value read as wall-clock time in `timeZone`, or null. */
export function fromLocalInput(value: string, timeZone: string): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m || !isIsoDate(m[1])) return null;
  return zonedToUtc(m[1], Number(m[2]), Number(m[3]), timeZone);
}
