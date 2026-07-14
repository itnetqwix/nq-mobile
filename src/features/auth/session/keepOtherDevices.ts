import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * When true, a fresh login keeps other devices signed in.
 * Default false = revoke other sessions on login (single-device soft lock).
 */
const STORAGE_KEY = "nq.auth.keepOtherDevices";

let cached: boolean | null = null;

export async function getKeepOtherDevicesSignedIn(): Promise<boolean> {
  if (cached !== null) return cached;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    cached = raw === "1";
  } catch {
    cached = false;
  }
  return cached;
}

export async function setKeepOtherDevicesSignedIn(enabled: boolean): Promise<void> {
  cached = enabled;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    /* best effort */
  }
}
