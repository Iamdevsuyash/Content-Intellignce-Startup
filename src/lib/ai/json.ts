import type { ZodType } from "zod";

/** Extract the first JSON object/array from an LLM response (handles ```json fences and prose). */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    // Fall back to the outermost {...} or [...]
    const start = Math.min(...["{", "["].map((c) => candidate.indexOf(c)).filter((i) => i >= 0));
    const end = Math.max(candidate.lastIndexOf("}"), candidate.lastIndexOf("]"));
    if (Number.isFinite(start) && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("No JSON found in model response");
  }
}

export function parseJsonWith<T>(schema: ZodType<T>, text: string): T {
  const raw = extractJson(text);
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Model JSON failed validation: ${result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
  return result.data;
}
