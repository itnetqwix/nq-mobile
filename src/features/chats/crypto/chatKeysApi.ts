import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import { loadOrCreateLocalChatKeys, publicKeyToBase64 } from "./chatEncryption";

export async function registerMyChatPublicKey(): Promise<void> {
  const keys = await loadOrCreateLocalChatKeys();
  const publicKey = publicKeyToBase64(keys.publicKey);
  await apiClient.put(API_ROUTES.user.chatPublicKeyMe, { publicKey });
}

export async function fetchPartnerChatPublicKey(userId: string): Promise<string | null> {
  const res = await apiClient.get(API_ROUTES.user.chatPublicKey(userId));
  const data = (res as { data?: { data?: { publicKey?: string } } })?.data?.data ?? (res as any)?.data;
  const pk = data?.publicKey;
  return typeof pk === "string" && pk.length > 0 ? pk : null;
}

export type PartnerChatKeys = { current: string | null; previous: string[] };

/**
 * A partner's current and replaced keys, newest first. `null` when the server cannot say
 * (servers without key history answer 404).
 */
export async function fetchPartnerChatKeyHistory(userId: string): Promise<PartnerChatKeys | null> {
  try {
    const res = await apiClient.get(API_ROUTES.user.chatPublicKeys(userId));
    const data = (res as any)?.data?.data ?? (res as any)?.data;
    const previous: unknown[] = Array.isArray(data?.previousKeys) ? data.previousKeys : [];
    return {
      current: typeof data?.publicKey === "string" && data.publicKey ? data.publicKey : null,
      previous: previous
        .map((entry) => (entry as { publicKey?: unknown } | null)?.publicKey)
        .filter((key): key is string => typeof key === "string" && key.length > 0),
    };
  } catch {
    return null;
  }
}
