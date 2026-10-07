/**
 * Argument reading for the trend scripts that works however they are launched:
 *
 *   npm run trends:scan -- --industry dermatologist --city "Kolkata, West Bengal"   (bash/cmd)
 *   npm run trends:scan '--' --industry dermatologist --city "Kolkata, West Bengal" (PowerShell)
 *   npm run trends:scan --industry dermatologist --city "Kolkata, West Bengal"      (no "--")
 *
 * Without "--" (PowerShell strips a bare --), npm takes the flags as its own settings and passes
 * only the values on, so values are also read by position (industry, city, name) and from
 * `npm_config_<name>`. `--location` clashes with npm's own setting, hence the `--city` alias.
 */
import { parseLocation } from "../src/lib/trend-intel/location";
import { INDUSTRY_NAMES, resolveIndustry } from "../src/lib/trend-intel/vocabulary";
import type { Industry } from "../src/lib/types";

/**
 * Plain values in this order also work: `npm run trends:scan dermatologist "Kolkata, West Bengal"
 * "Glow Skin Clinic"`. It is also what npm passes on when PowerShell drops "--": npm keeps the flag
 * names as its own settings and forwards only the values.
 */
const POSITIONAL = ["industry", "city", "name"];

function positional(): string[] {
  const args = process.argv.slice(2);
  return args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
}

export function arg(names: string | string[], fallback?: string): string | undefined {
  const list = Array.isArray(names) ? names : [names];
  for (const name of list) {
    const i = process.argv.indexOf(`--${name}`);
    if (i >= 0 && process.argv[i + 1] !== undefined) return process.argv[i + 1];
    const env = process.env[`npm_config_${name.replace(/-/g, "_")}`];
    if (env && env !== "true") return env;
  }
  const slot = POSITIONAL.findIndex((p) => list.includes(p));
  return (slot >= 0 ? positional()[slot] : undefined) ?? fallback;
}

/** Industry from an id or everyday name; exits with the accepted names when unknown. */
export function industryArg(fallback: string): { industry: Industry; services: string[] } {
  const raw = arg("industry", fallback)!;
  const resolved = resolveIndustry(raw);
  if (!resolved) {
    console.error(`Unknown industry "${raw}". Use one of:\n  ${INDUSTRY_NAMES.join(", ")}`);
    process.exit(2);
  }
  return resolved;
}

/** Location as typed, cleaned to "City, State" ("<kolkata, westbengal" → "Kolkata, West Bengal"). */
export function locationArg(fallback: string): string {
  const loc = parseLocation(arg(["location", "place", "city"], fallback)!);
  return [loc.city, loc.region].filter(Boolean).join(", ") || fallback;
}

export function listArg(name: string, fallback: string[] = []): string[] {
  const v = arg(name);
  return v ? v.split(",").map((s) => s.trim()).filter(Boolean) : fallback;
}
