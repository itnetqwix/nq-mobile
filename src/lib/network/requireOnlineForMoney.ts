import { Alert } from "react-native";
import { isNetworkOnline } from "../networkStatusStore";
import { MONEY_OFFLINE_BODY, MONEY_OFFLINE_TITLE } from "./moneyOfflineCopy";

export { MONEY_OFFLINE_BODY, MONEY_OFFLINE_TITLE } from "./moneyOfflineCopy";

/**
 * Gate booking / pay / top-up before any Stripe or book API call.
 * Returns false after showing a clear Alert when offline.
 */
export function requireOnlineForMoney(opts?: {
  title?: string;
  body?: string;
}): boolean {
  if (isNetworkOnline()) return true;
  Alert.alert(
    opts?.title ?? MONEY_OFFLINE_TITLE,
    opts?.body ?? MONEY_OFFLINE_BODY
  );
  return false;
}

/** Throw for mutationFns that should fail closed when offline. */
export function assertOnlineForMoney(message = MONEY_OFFLINE_BODY): void {
  if (!isNetworkOnline()) throw new Error(message);
}
