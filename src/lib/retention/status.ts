import type { OutreachStatus } from "./types";

/** Statuses of a message that never reached the person; they do not start a cooldown. */
const NOT_DELIVERED: readonly OutreachStatus[] = ["failed", "blocked"];

export function countsTowardCooldown(status: OutreachStatus): boolean {
  return !NOT_DELIVERED.includes(status);
}

/** The order an API message moves through; a callback may only move it forward. */
const LADDER: readonly OutreachStatus[] = ["pending", "queued", "sent", "delivered", "read"];

/**
 * The status a delivery callback should set, or null to ignore it. Providers retry callbacks and
 * deliver them out of order ("sent" can arrive after "delivered"), so a status only ever moves
 * forward; `failed` ends a message that had not been delivered yet; rows that are not API messages
 * in flight (`opened`, `blocked`, `failed`, `read`) are left alone.
 */
export function advanceStatus(current: OutreachStatus, incoming: OutreachStatus): OutreachStatus | null {
  const from = LADDER.indexOf(current);
  if (from === -1) return null;
  if (incoming === "failed") return from < LADDER.indexOf("delivered") ? "failed" : null;
  const to = LADDER.indexOf(incoming);
  return to > from ? incoming : null;
}
