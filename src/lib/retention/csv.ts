import { parseAppointment, parseFlexibleDate } from "./dates";
import { RETENTION_LANGUAGES, type RetentionLanguage } from "./types";
import { validateContactInput, type ValidInput } from "./validate";

export const MAX_IMPORT_ROWS = 2000;

/** Header names accepted for each field, compared lowercase with spaces, dashes and underscores removed. */
const HEADERS: Record<string, string[]> = {
  name: ["name", "patient", "patientname", "customer", "customername"],
  phone: ["phone", "mobile", "mobileno", "mobilenumber", "whatsapp", "whatsappnumber", "number", "contact"],
  language: ["language", "lang"],
  treatment: ["treatment", "service", "reason", "procedure"],
  lastVisitOn: ["lastvisit", "lastvisiton", "lastvisitdate", "lastvisited"],
  followUpOn: ["followup", "followupon", "followupdate", "nextvisit", "nextvisitdate", "nextdue"],
  appointmentAt: ["appointment", "appointmentat", "appointmentdate", "appointmenttime"],
  recallAfterDays: ["recalldays", "recallafterdays", "recallafter", "revisitdays"],
  consent: ["consent", "optin", "agreed"],
  notes: ["notes", "note", "remarks"],
};

export const CSV_TEMPLATE = [
  "name,phone,language,treatment,last visit,follow up,appointment,recall days,consent",
  "Priya Sharma,98765 43210,hi,Laser hair removal,2026-09-02,2026-10-14,,90,yes",
  "Rahul Verma,+91 91234 56780,en,Acne treatment,12/08/2026,,15/10/2026 4:30 PM,60,yes",
].join("\n");

/** Splits CSV text into rows of cells, handling quotes, escaped quotes, and CRLF or LF endings. */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const norm = (header: string) => header.toLowerCase().replace(/[\s_\-]/g, "");

function parseLanguage(cell: string): RetentionLanguage | undefined {
  const v = cell.trim().toLowerCase();
  if (!v) return undefined;
  if (v === "hi" || v === "hindi" || v === "हिंदी" || v === "हिन्दी") return "hi";
  if (v === "en" || v === "english") return "en";
  return undefined;
}

export interface ImportRow {
  /** 1-based line number in the file, counting the header as line 1. */
  line: number;
  value: ValidInput;
}

export interface ImportParse {
  rows: ImportRow[];
  errors: Array<{ line: number; message: string }>;
}

/**
 * Parses a patient list. The first row is the header; only name and phone columns are required.
 * Bad rows are reported with their line number and skipped; good rows still import. When a phone
 * number appears twice, the later row wins.
 */
export function parseContactsCsv(text: string, timeZone: string): ImportParse {
  const raw = parseCsvRows(text);
  if (raw.length === 0) return { rows: [], errors: [{ line: 1, message: "The file is empty" }] };

  const columns = new Map<string, number>();
  raw[0].forEach((h, i) => {
    const key = Object.entries(HEADERS).find(([, names]) => names.includes(norm(h)))?.[0];
    if (key && !columns.has(key)) columns.set(key, i);
  });
  if (!columns.has("name") || !columns.has("phone")) {
    return { rows: [], errors: [{ line: 1, message: 'The first row must have "name" and "phone" columns' }] };
  }
  const dataRows = raw.slice(1);
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return { rows: [], errors: [{ line: 1, message: `Too many rows (${dataRows.length}); import at most ${MAX_IMPORT_ROWS} at a time` }] };
  }

  const cell = (row: string[], key: string) => (columns.has(key) ? (row[columns.get(key)!] ?? "").trim() : "");
  const byPhone = new Map<string, ImportRow>();
  const errors: ImportParse["errors"] = [];

  dataRows.forEach((row, idx) => {
    const line = idx + 2;
    const fail = (message: string) => errors.push({ line, message });

    const lastVisit = cell(row, "lastVisitOn");
    const followUp = cell(row, "followUpOn");
    const appointment = cell(row, "appointmentAt");
    const language = cell(row, "language");
    if (lastVisit && !parseFlexibleDate(lastVisit)) return fail(`Last visit "${lastVisit}" is not a date (use 14/10/2026 or 2026-10-14)`);
    if (followUp && !parseFlexibleDate(followUp)) return fail(`Follow-up "${followUp}" is not a date (use 14/10/2026 or 2026-10-14)`);
    const appointmentAt = appointment ? parseAppointment(appointment, timeZone) : null;
    if (appointment && !appointmentAt) return fail(`Appointment "${appointment}" is not a date and time (use 14/10/2026 4:30 PM)`);
    if (language && !parseLanguage(language)) return fail(`Language "${language}" must be one of ${RETENTION_LANGUAGES.join(", ")}`);

    const result = validateContactInput({
      name: cell(row, "name"),
      phone: cell(row, "phone"),
      language: parseLanguage(language),
      treatment: cell(row, "treatment"),
      lastVisitOn: lastVisit ? parseFlexibleDate(lastVisit) : null,
      followUpOn: followUp ? parseFlexibleDate(followUp) : null,
      appointmentAt: appointmentAt?.toISOString() ?? null,
      recallAfterDays: cell(row, "recallAfterDays") || null,
      consent: /^(y|yes|true|1|confirmed)$/i.test(cell(row, "consent")) ? "confirmed" : "unknown",
      notes: cell(row, "notes"),
    });
    if (!result.ok) return fail(result.error);
    byPhone.set(result.value.phone, { line, value: result.value });
  });

  return { rows: [...byPhone.values()], errors };
}
