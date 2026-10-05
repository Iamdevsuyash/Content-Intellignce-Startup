/** UTC-safe date helpers for YYYY-MM-DD strings (identical output on server and client). */

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function toDate(s: string) {
  return new Date(s + "T00:00:00Z");
}
export function toStr(d: Date) {
  return d.toISOString().slice(0, 10);
}
export function addDays(s: string, n: number) {
  const d = toDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return toStr(d);
}
export function addMonths(s: string, n: number) {
  const d = toDate(s);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  return toStr(d);
}
export function startOfMonth(s: string) {
  return s.slice(0, 8) + "01";
}
/** Monday-based weekday index 0..6 */
export function weekdayMon(s: string) {
  return (toDate(s).getUTCDay() + 6) % 7;
}
export function startOfWeek(s: string) {
  return addDays(s, -weekdayMon(s));
}
export function monthLabel(s: string) {
  const d = toDate(s);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
export function dayNumber(s: string) {
  return Number(s.slice(8, 10));
}
export function shortDate(s: string) {
  const d = toDate(s);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`;
}
export function longDate(s: string) {
  const d = toDate(s);
  return `${WEEKDAYS[weekdayMon(s)]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
export function sameMonth(a: string, b: string) {
  return a.slice(0, 7) === b.slice(0, 7);
}
/** 6x7 grid of dates covering the month view (Monday start). */
export function monthGrid(monthStart: string) {
  const first = startOfWeek(startOfMonth(monthStart));
  const weeks: string[][] = [];
  let cursor = first;
  for (let w = 0; w < 6; w++) {
    const row: string[] = [];
    for (let d = 0; d < 7; d++) {
      row.push(cursor);
      cursor = addDays(cursor, 1);
    }
    weeks.push(row);
    // Stop early if next row is entirely in the next month
    if (w >= 3 && !sameMonth(cursor, monthStart) && weekdayMon(cursor) === 0) break;
  }
  return weeks;
}
export function weekDates(anyDay: string) {
  const start = startOfWeek(anyDay);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
export function fmtTime(t?: string) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hh}:${String(m).padStart(2, "0")}${suffix}` : `${hh}${suffix}`;
}
