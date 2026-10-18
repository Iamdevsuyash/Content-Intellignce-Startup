import "server-only";
import { isAccountLevelFailure } from "./errors";
import { CloudError, type CloudClient } from "./cloud/types";
import { loadCredentials, sealToken } from "./credentials";
import type { WaStore } from "./store";
import type { WaAccount, WaTemplate } from "./types";

export class ConnectionError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export interface ConnectInput {
  wabaId: string;
  phoneNumberId: string;
  accessToken: string;
}

const ID = /^\d{5,25}$/;

export interface ConnectResult {
  account: WaAccount;
  templates: WaTemplate[];
  /** Things that did not block the connection but need attention, e.g. the webhook subscription. */
  warnings: string[];
}

/**
 * Connects a workspace's WhatsApp Business Account: proves the token works on that phone number with Meta,
 * stores it encrypted, subscribes the app to the account's webhooks and pulls the templates. Nothing is saved
 * when Meta rejects the token, so a typo never leaves a half-connected account behind.
 */
export async function connectAccount(
  deps: { store: WaStore; client: CloudClient; workspaceId: string; actorId: string | null },
  input: ConnectInput,
): Promise<ConnectResult> {
  const { store, client, workspaceId, actorId } = deps;
  const wabaId = input.wabaId.trim();
  const phoneNumberId = input.phoneNumberId.trim();
  const accessToken = input.accessToken.trim();
  if (!ID.test(wabaId)) throw new ConnectionError("The WhatsApp Business Account ID should be a number.");
  if (!ID.test(phoneNumberId)) throw new ConnectionError("The phone number ID should be a number (it is not the phone number itself).");
  if (accessToken.length < 20) throw new ConnectionError("Paste the full access token.");

  const creds = { accessToken, phoneNumberId, wabaId };
  let info;
  try {
    info = await client.validateConnection(creds);
  } catch (err) {
    if (err instanceof CloudError) throw new ConnectionError(`WhatsApp did not accept these details: ${err.message}`, err.failure.network ? 502 : 422);
    throw err;
  }

  const account = await store.saveAccount(workspaceId, {
    provider: client.provider,
    wabaId,
    phoneNumberId,
    displayPhone: info.displayPhone,
    verifiedName: info.verifiedName,
    qualityRating: info.qualityRating,
    secretEnc: sealToken(workspaceId, accessToken),
  });
  await store.appendAudit(workspaceId, { actorId, action: "account.connect", entityType: "account", entityId: account.id, detail: { provider: client.provider, phoneNumberId, wabaId } });

  const warnings: string[] = [];
  try {
    await client.subscribeApp(creds);
  } catch (err) {
    warnings.push(`Connected, but WhatsApp would not subscribe this app to the account's webhooks (${err instanceof Error ? err.message : "unknown error"}). Delivery status will not update until that is fixed.`);
  }
  let templates: WaTemplate[] = [];
  try {
    templates = (await syncTemplates({ store, client, workspaceId })).templates;
  } catch (err) {
    warnings.push(`Connected, but the templates could not be loaded (${err instanceof Error ? err.message : "unknown error"}). Try syncing again.`);
  }
  return { account: (await store.getAccount(workspaceId)) ?? account, templates, warnings };
}

export async function disconnectAccount(deps: { store: WaStore; workspaceId: string; actorId: string | null }): Promise<void> {
  const { store, workspaceId, actorId } = deps;
  const account = await store.getAccount(workspaceId);
  if (!account) return;
  await store.deleteAccount(workspaceId);
  await store.appendAudit(workspaceId, { actorId, action: "account.disconnect", entityType: "account", entityId: account.id, detail: { phoneNumberId: account.phoneNumberId } });
}

/** Pulls the account's templates from Meta. An expired token marks the account invalid so the page asks to reconnect. */
export async function syncTemplates(deps: { store: WaStore; client: CloudClient; workspaceId: string }): Promise<{ templates: WaTemplate[] }> {
  const { store, client, workspaceId } = deps;
  const creds = await loadCredentials(store, workspaceId);
  if (!creds) throw new ConnectionError("Connect a WhatsApp Business Account first.", 409);
  let synced;
  try {
    synced = await client.listTemplates(creds);
  } catch (err) {
    if (err instanceof CloudError) {
      if (isAccountLevelFailure(err.failure)) await store.updateAccount(workspaceId, { status: "invalid" });
      throw new ConnectionError(`WhatsApp could not list templates: ${err.message}`, 502);
    }
    throw err;
  }
  const templates = await store.syncTemplates(workspaceId, synced);
  await store.updateAccount(workspaceId, { templatesSyncedAt: new Date().toISOString() });
  return { templates };
}
