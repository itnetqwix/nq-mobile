import AsyncStorage from "@react-native-async-storage/async-storage";
import { EMPTY_CONTINUE_STATE, pruneContinueState, type ContinueState } from "./continuePolicy";

/** Per-user (not per-device) memory, so a shared phone never hides or shows another account's notice. */
const key = (userId: string) => `@netqwix:planContinue.v1:${userId}`;

export async function loadContinueState(userId: string): Promise<ContinueState> {
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    if (!raw) return EMPTY_CONTINUE_STATE;
    const parsed = JSON.parse(raw);
    return {
      byKind: parsed?.byKind && typeof parsed.byKind === "object" ? parsed.byKind : {},
      perPeriod: parsed?.perPeriod && typeof parsed.perPeriod === "object" ? parsed.perPeriod : {},
    };
  } catch {
    return EMPTY_CONTINUE_STATE;
  }
}

export async function saveContinueState(userId: string, state: ContinueState, activeKey: string | null): Promise<void> {
  try {
    await AsyncStorage.setItem(key(userId), JSON.stringify(pruneContinueState(state, activeKey)));
  } catch {
    /* losing the cap memory only means one extra reminder, never a failure */
  }
}
