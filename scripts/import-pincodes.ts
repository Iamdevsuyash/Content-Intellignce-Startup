/**
 * Builds exact 6-digit entries for data/india-pincodes.json from the official "All India Pincode
 * Directory" CSV (data.gov.in). Download the CSV yourself (it is large and its licence is
 * data.gov.in's), then:
 *
 *   npm run trends:import-pincodes -- --csv path/to/pincode.csv
 *
 * Expected columns (case-insensitive): pincode, officename, district, statename, latitude, longitude.
 * One entry per PIN; every office with that PIN is listed (used as locality chips). Rows without a
 * recognised state are skipped. The existing 3-digit prefix table is kept.
 */
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { INDIAN_REGIONS } from "../src/lib/trends/location/states";

export interface PinRow {
  pincode: string;
  officename: string;
  district: string;
  statename: string;
  latitude?: number;
  longitude?: number;
}

export function parseCsv(text: string): PinRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const split = (line: string) => [...line.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map((m) => (m[2] ?? m[1]).trim()).slice(0, -1);
  const header = split(lines[0]).map((h) => h.toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const idx = { pin: col("pincode"), office: col("officename"), district: col("district"), state: col("statename"), lat: col("latitude"), lng: col("longitude") };
  if (idx.pin < 0 || idx.state < 0) throw new Error("CSV needs pincode and statename columns");
  return lines.slice(1).map((l) => {
    const c = split(l);
    const num = (i: number) => (i >= 0 && c[i] && c[i] !== "NA" && Number.isFinite(Number(c[i])) ? Number(c[i]) : undefined);
    return { pincode: c[idx.pin], officename: idx.office >= 0 ? c[idx.office] : "", district: idx.district >= 0 ? c[idx.district] : "", statename: c[idx.state], latitude: num(idx.lat), longitude: num(idx.lng) };
  });
}

interface Entry {
  city?: string;
  district?: string;
  stateCode: string;
  lat?: number;
  lng?: number;
  offices: string[];
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());

export function buildPins(rows: PinRow[]): Record<string, Entry> {
  const out: Record<string, Entry> = {};
  for (const r of rows) {
    if (!/^[1-9]\d{5}$/.test(r.pincode)) continue;
    const stateCode = INDIAN_REGIONS[r.statename.toLowerCase().replace(/&/g, "and").trim()];
    if (!stateCode) continue;
    const e = (out[r.pincode] ??= { district: r.district ? titleCase(r.district) : undefined, city: undefined, stateCode, lat: r.latitude, lng: r.longitude, offices: [] });
    const office = r.officename.replace(/\s+(B\.O|S\.O|H\.O|G\.P\.O\.?)$/i, "").trim();
    if (office && !e.offices.includes(office)) e.offices.push(office);
    if (e.lat === undefined && r.latitude !== undefined) {
      e.lat = r.latitude;
      e.lng = r.longitude;
    }
  }
  return out;
}

function main() {
  const i = process.argv.indexOf("--csv");
  const csv = i >= 0 ? process.argv[i + 1] : process.env.npm_config_csv;
  if (!csv) throw new Error("Pass --csv <path>");
  const file = path.resolve("data/india-pincodes.json");
  const data = JSON.parse(readFileSync(file, "utf-8")) as { _note: string; prefixes: unknown; pins: Record<string, unknown> };
  const pins = buildPins(parseCsv(readFileSync(csv, "utf-8")));
  data.pins = { ...data.pins, ...pins };
  writeFileSync(file, JSON.stringify(data));
  console.log(`Wrote ${Object.keys(data.pins).length} exact PIN entries to ${file}.`);
}

if (process.argv[1]?.includes("import-pincodes")) main();
