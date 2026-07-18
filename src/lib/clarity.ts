import { Platform } from "react-native";

// Own Clarity project only — Settings → Overview. Do not reuse web/admin ids.
// Native SDK needs EAS/dev-client rebuild (not Expo Go).
const PROJECT_ID = String(process.env.EXPO_PUBLIC_CLARITY_PROJECT_ID ?? "")
  .replace(/^['"]|['"]$/g, "")
  .trim();

let inited = false;

function clarity(): typeof import("@microsoft/react-native-clarity") | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("@microsoft/react-native-clarity");
  } catch {
    return null;
  }
}

function shouldInit(): boolean {
  if (Platform.OS === "web") return false;
  if (!PROJECT_ID) return false;
  if (__DEV__ && process.env.EXPO_PUBLIC_CLARITY_IN_DEV !== "1") {
    if (__DEV__) {
      console.info(
        "[Clarity] skipped in __DEV__ (set EXPO_PUBLIC_CLARITY_IN_DEV=1 to enable)"
      );
    }
    return false;
  }
  return true;
}

export function initMobileClarity(): void {
  if (inited || !shouldInit()) return;
  const Clarity = clarity();
  if (!Clarity) return;
  try {
    Clarity.initialize(PROJECT_ID);
    Clarity.setCustomTag("app", "mobile");
    inited = true;
  } catch (err) {
    if (__DEV__) console.warn("[Clarity] init failed:", err);
  }
}

export function identifyClarityUser(
  user: Record<string, unknown> | null | undefined
): void {
  if (!inited || !user) return;
  const Clarity = clarity();
  if (!Clarity) return;
  const customId = String(user._id ?? user.id ?? "").trim();
  if (!customId) return;
  try {
    Clarity.setCustomUserId(customId);
    const accountType = String(
      user.account_type ?? user.accountType ?? ""
    ).trim();
    if (accountType) Clarity.setCustomTag("account_type", accountType);
  } catch {
    // SDK warming up
  }
}

export function clearClarityUser(): void {
  // ponytail: RN SDK requires customUserId length 1–255; no official clear — leave last id until next identify
}

export function setClarityScreenName(name: string | undefined): void {
  if (!inited || !name) return;
  const Clarity = clarity();
  if (!Clarity) return;
  try {
    Clarity.setCurrentScreenName(name);
  } catch {
    // ignore
  }
}
