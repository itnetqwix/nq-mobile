import * as SecureStore from "expo-secure-store";
import { STORAGE_KEYS } from "../../../constants/storageKeys";
import { getRememberMe } from "./rememberMe";

/** In-memory fallback when Remember me is off (cleared when the process dies). */
const memory: {
  accessToken: string | null;
  refreshToken: string | null;
  sessionId: string | null;
  accountType: string | null;
} = {
  accessToken: null,
  refreshToken: null,
  sessionId: null,
  accountType: null,
};

function clearMemory() {
  memory.accessToken = null;
  memory.refreshToken = null;
  memory.sessionId = null;
  memory.accountType = null;
}

export async function getAccessToken(): Promise<string | null> {
  if (memory.accessToken) return memory.accessToken;
  return SecureStore.getItemAsync(STORAGE_KEYS.ACCESS_TOKEN);
}

export async function getRefreshToken(): Promise<string | null> {
  if (memory.refreshToken) return memory.refreshToken;
  return SecureStore.getItemAsync(STORAGE_KEYS.REFRESH_TOKEN);
}

export async function getSessionId(): Promise<string | null> {
  if (memory.sessionId) return memory.sessionId;
  return SecureStore.getItemAsync(STORAGE_KEYS.SESSION_ID);
}

export async function getAccountType(): Promise<string | null> {
  if (memory.accountType) return memory.accountType;
  return SecureStore.getItemAsync(STORAGE_KEYS.ACC_TYPE);
}

export async function saveSession(
  accessToken: string,
  accountType: string,
  extras?: { refreshToken?: string; sessionId?: string }
): Promise<void> {
  const remember = await getRememberMe();
  if (!remember) {
    // Session-only: never write SecureStore so a kill signs the user out.
    await clearSecureOnly();
    memory.accessToken = accessToken;
    memory.accountType = accountType;
    memory.refreshToken = extras?.refreshToken ?? null;
    memory.sessionId = extras?.sessionId ?? null;
    return;
  }

  clearMemory();
  await SecureStore.setItemAsync(STORAGE_KEYS.ACCESS_TOKEN, accessToken);
  await SecureStore.setItemAsync(STORAGE_KEYS.ACC_TYPE, accountType);
  if (extras?.refreshToken) {
    await SecureStore.setItemAsync(STORAGE_KEYS.REFRESH_TOKEN, extras.refreshToken);
  }
  if (extras?.sessionId) {
    await SecureStore.setItemAsync(STORAGE_KEYS.SESSION_ID, extras.sessionId);
  }
}

async function clearSecureOnly(): Promise<void> {
  await Promise.allSettled([
    SecureStore.deleteItemAsync(STORAGE_KEYS.ACCESS_TOKEN),
    SecureStore.deleteItemAsync(STORAGE_KEYS.ACC_TYPE),
    SecureStore.deleteItemAsync(STORAGE_KEYS.REFRESH_TOKEN),
    SecureStore.deleteItemAsync(STORAGE_KEYS.SESSION_ID),
  ]);
}

export async function clearSession(): Promise<void> {
  clearMemory();
  await clearSecureOnly();
}
