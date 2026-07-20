import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Remember me — persist session across app kills (~30d refresh TTL from API).
 * Default true so existing users stay signed in.
 */
const STORAGE_KEY = "nq.auth.rememberMe";

let cached: boolean | null = null;

export async function getRememberMe(): Promise<boolean> {
  if (cached !== null) return cached;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    // Default on when unset.
    cached = raw === null ? true : raw === "1";
  } catch {
    cached = true;
  }
  return cached;
}

export async function setRememberMe(enabled: boolean): Promise<void> {
  cached = enabled;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    /* best effort */
  }
}
