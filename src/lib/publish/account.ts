/**
 * Loads the credentials a workspace publishes with: its stored connection, decrypted. For the
 * direct providers it also hands the adapter a way to store a refreshed OAuth token (re-encrypted,
 * label kept), so a token renewed during a publish or an insights sync is not lost. Server only.
 */
import "server-only";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secret-box";
import { getRepository } from "@/lib/data";
import { isDirectProvider, type PublishAccount } from "./types";

/** `{}` when the workspace has no connection (Ayrshare then posts to the server's own profile). */
export async function loadPublishAccount(workspaceId: string, provider: string): Promise<PublishAccount> {
  const repo = await getRepository();
  const connection = await repo.getSocialConnection(workspaceId, provider);
  if (!connection) return {};
  const account: PublishAccount = { profileKey: decryptSecret(connection.secretEnc) };
  if (isDirectProvider(provider)) {
    account.onCredentialsChanged = async (secret) => {
      await repo.saveSocialConnection(workspaceId, { provider, label: connection.label, secretEnc: encryptSecret(secret) });
    };
  }
  return account;
}
