import * as SecureStore from "expo-secure-store";
import { STORAGE_KEYS } from "../../../constants/storageKeys";
import { clearProfileCache } from "./profileCache";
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

/** Background push/CallKeep wakes can run while the device is locked. */
const KEYCHAIN_OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

/**
 * Cache the first successful keychain read so later reads (socket reconnect,
 * API calls after a locked-device wake) never hit the keychain again.
 */
async function readCached(field: keyof typeof memory, key: string): Promise<string | null> {
  if (memory[field]) return memory[field];
  const value = await SecureStore.getItemAsync(key);
  if (value) memory[field] = value;
  return value;
}

export async function getAccessToken(): Promise<string | null> {
  return readCached("accessToken", STORAGE_KEYS.ACCESS_TOKEN);
}

export async function getRefreshToken(): Promise<string | null> {
  return readCached("refreshToken", STORAGE_KEYS.REFRESH_TOKEN);
}

export async function getSessionId(): Promise<string | null> {
  return readCached("sessionId", STORAGE_KEYS.SESSION_ID);
}

export async function getAccountType(): Promise<string | null> {
  return readCached("accountType", STORAGE_KEYS.ACC_TYPE);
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
  await SecureStore.setItemAsync(STORAGE_KEYS.ACCESS_TOKEN, accessToken, KEYCHAIN_OPTS);
  await SecureStore.setItemAsync(STORAGE_KEYS.ACC_TYPE, accountType, KEYCHAIN_OPTS);
  if (extras?.refreshToken) {
    await SecureStore.setItemAsync(STORAGE_KEYS.REFRESH_TOKEN, extras.refreshToken, KEYCHAIN_OPTS);
  }
  if (extras?.sessionId) {
    await SecureStore.setItemAsync(STORAGE_KEYS.SESSION_ID, extras.sessionId, KEYCHAIN_OPTS);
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
  await Promise.all([clearSecureOnly(), clearProfileCache()]);
}
