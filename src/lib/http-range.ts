/** HTTP byte ranges for file responses: browsers need them to seek in videos, Safari to play them. */

/** A single `bytes=` range (`a-b`, `a-` or `-n`); null when absent or not a single range. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | "invalid" | null {
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start > end || start >= size ? "invalid" : { start, end };
}
