import AsyncStorage from "@react-native-async-storage/async-storage";

export const EXPERT_APPLICATION_JUST_SUBMITTED_KEY =
  "nq_expert_application_just_submitted";

export async function markExpertApplicationJustSubmitted(): Promise<void> {
  await AsyncStorage.setItem(EXPERT_APPLICATION_JUST_SUBMITTED_KEY, "1");
}

export async function consumeExpertApplicationJustSubmitted(): Promise<boolean> {
  const v = await AsyncStorage.getItem(EXPERT_APPLICATION_JUST_SUBMITTED_KEY);
  if (v !== "1") return false;
  await AsyncStorage.removeItem(EXPERT_APPLICATION_JUST_SUBMITTED_KEY);
  return true;
}

export async function peekExpertApplicationJustSubmitted(): Promise<boolean> {
  const v = await AsyncStorage.getItem(EXPERT_APPLICATION_JUST_SUBMITTED_KEY);
  return v === "1";
}
