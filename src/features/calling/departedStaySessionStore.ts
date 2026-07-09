import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "@netqwix:departed.stay.session";

/** User left after partner chose Stay — dashboard polls until booked end. */
export async function stashDepartedStaySession(sessionId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, sessionId);
  } catch {
    /* noop */
  }
}

export async function peekDepartedStaySession(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function clearDepartedStaySession(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    /* noop */
  }
}
