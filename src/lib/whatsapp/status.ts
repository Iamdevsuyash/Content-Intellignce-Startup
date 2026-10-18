import type { RecipientStatus } from "./types";

/** The order a message moves through; a delivery callback may only move it forward. */
const LADDER: readonly RecipientStatus[] = ["queued", "sending", "submitted", "sent", "delivered", "read"];

/**
 * The status a Meta delivery callback should set, or null to ignore it. Callbacks are retried and arrive out
 * of order, so a status only moves forward; `failed` ends a message that had not been delivered yet; rows that
 * are final (`failed`, `skipped`) or not yet handed to Meta (`queued`, `sending`) are left alone.
 */
export function advanceRecipientStatus(current: RecipientStatus, incoming: "sent" | "delivered" | "read" | "failed"): RecipientStatus | null {
  if (current === "queued" || current === "sending") return null;
  const from = LADDER.indexOf(current);
  if (from === -1) return null;
  if (incoming === "failed") return from < LADDER.indexOf("delivered") ? "failed" : null;
  return LADDER.indexOf(incoming) > from ? incoming : null;
}

/** Whether a recipient is still waiting to be sent or being sent by us. */
export function isRecipientPending(status: RecipientStatus): boolean {
  return status === "queued" || status === "sending";
}
