/**
 * The WhatsApp access token is encrypted (AES-256-GCM, `WHATSAPP_TOKEN_KEY`) and bound to its workspace,
 * so a sealed value copied to another workspace's row fails to decrypt. It is opened only on the server,
 * per call, and never logged or returned to a browser.
 */
import "server-only";
import { decryptSecret, encryptSecret, secretKeyConfigured } from "@/lib/crypto/secret-box";
import type { WaStore } from "./store";
import type { CloudCredentials } from "./cloud/types";

const aad = (workspaceId: string) => `${workspaceId}:whatsapp`;

export function whatsappKeyConfigured(): boolean {
  return secretKeyConfigured("whatsapp");
}

export function sealToken(workspaceId: string, accessToken: string): string {
  return encryptSecret(accessToken, { purpose: "whatsapp", aad: aad(workspaceId) });
}

export function openToken(workspaceId: string, sealed: string): string {
  return decryptSecret(sealed, { purpose: "whatsapp", aad: aad(workspaceId) });
}

/** The credentials for a workspace's connected account, or null when it has none or it is not usable. */
export async function loadCredentials(store: WaStore, workspaceId: string): Promise<CloudCredentials | null> {
  const account = await store.getAccount(workspaceId);
  if (!account || account.status !== "connected") return null;
  const sealed = await store.getAccountSecret(workspaceId);
  if (!sealed) return null;
  return { accessToken: openToken(workspaceId, sealed), phoneNumberId: account.phoneNumberId, wabaId: account.wabaId };
}
