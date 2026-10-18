import { parseCsvRows } from "@/lib/retention/csv";
import { parseConsentCell } from "./consent";
import type { WaContactInput } from "./types";
import { validateContactInput } from "./validate";

export const MAX_IMPORT_ROWS = 5000;

export const CONTACTS_CSV_TEMPLATE = [
  "name,phone,consent,consent date,consent source,tags,city",
  "Priya Sharma,98765 43210,yes,2026-09-02,signup form,vip;pune,Pune",
  "Rahul Verma,+91 91234 56780,,,,,Mumbai",
].join("\n");

const norm = (h: string) => h.toLowerCase().replace(/[\s_\-]/g, "");
const KNOWN: Record<string, string> = {
  name: "name",
  customer: "name",
  customername: "name",
  phone: "phone",
  mobile: "phone",
  mobilenumber: "phone",
  whatsapp: "phone",
  whatsappnumber: "phone",
  number: "phone",
  consent: "consent",
  optin: "consent",
  consentdate: "consentAt",
  consentat: "consentAt",
  consentsource: "consentSource",
  source: "source",
  tags: "tags",
  tag: "tags",
  segment: "tags",
};

export interface ContactsImportParse {
  valid: Required<WaContactInput>[];
  errors: { line: number; error: string }[];
  /** Rows dropped because the same number appeared earlier in the file. */
  duplicatesInFile: number;
}

/**
 * Reads a contacts CSV. Consent is taken only from the file's consent column: blank or unrecognised means
 * "unknown" (and such contacts are not messaged). A "yes" without a consent source is recorded as "csv import".
 * Unrecognised columns become custom fields. Rows are checked one by one; a bad row never stops the rest.
 */
export function parseContactsCsv(text: string, now = new Date()): ContactsImportParse {
  const rows = parseCsvRows(text);
  const out: ContactsImportParse = { valid: [], errors: [], duplicatesInFile: 0 };
  if (rows.length < 2) {
    out.errors.push({ line: 1, error: "The file needs a header row and at least one contact." });
    return out;
  }
  if (rows.length - 1 > MAX_IMPORT_ROWS) {
    out.errors.push({ line: 1, error: `Too many rows (limit ${MAX_IMPORT_ROWS}). Split the file.` });
    return out;
  }
  const headers = rows[0].map((h) => h.trim());
  const fields = headers.map((h) => KNOWN[norm(h)]);
  if (!fields.includes("phone")) {
    out.errors.push({ line: 1, error: "No phone column found (use a header such as phone or mobile)." });
    return out;
  }
  const firstLineOf = new Map<string, number>();
  for (let i = 1; i < rows.length; i++) {
    const line = i + 1;
    const raw: Record<string, unknown> = {};
    const metadata: Record<string, string> = {};
    let consentCell: string | undefined;
    rows[i].forEach((cell, c) => {
      const field = fields[c];
      const value = cell.trim();
      if (!headers[c] || !value) return;
      if (field === "tags") raw.tags = value.split(/[;|]/);
      else if (field === "consent") consentCell = value;
      else if (field) raw[field] = value;
      else metadata[headers[c]] = value;
    });
    const consentStatus = parseConsentCell(consentCell);
    const result = validateContactInput({
      ...raw,
      metadata,
      source: (raw.source as string | undefined) ?? "import",
      consentStatus,
      consentSource: consentStatus === "opted_in" ? ((raw.consentSource as string | undefined) ?? "csv import") : "",
    }, now);
    if (!result.ok) {
      out.errors.push({ line, error: result.error });
      continue;
    }
    const earlier = firstLineOf.get(result.value.phone);
    if (earlier) {
      out.duplicatesInFile++;
      out.errors.push({ line, error: `Duplicate of line ${earlier} (same phone number).` });
      continue;
    }
    firstLineOf.set(result.value.phone, line);
    out.valid.push(result.value);
  }
  return out;
}
