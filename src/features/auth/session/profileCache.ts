/**
 * Last signed-in profile, so a cold start on a slow network can open the app without waiting for `/user/me`.
 * Never holds tokens (those stay in SecureStore), and `clearSession` wipes it.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getRememberMe } from "./rememberMe";

const KEY = "nq.auth.profile.v1";

export type CachedProfile = {
  user: Record<string, unknown>;
  accountType: string | null;
};

export async function saveProfileCache(profile: CachedProfile): Promise<void> {
  try {
    // Remember me off: the session dies with the process, so nothing about it is written to disk.
    if (!(await getRememberMe())) return;
    await AsyncStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    /* cache only */
  }
}

export async function loadProfileCache(): Promise<CachedProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedProfile;
    return parsed?.user ? parsed : null;
  } catch {
    return null;
  }
}

export async function clearProfileCache(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    /* cache only */
  }
}
