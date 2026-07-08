import { shouldDeliverNotification } from "./notificationAudience";

/** Updated by `PushNotificationBridge` from auth context. */
let activeAccountType: string | null = null;

export function setActiveNotificationAccountType(
  accountType: string | null | undefined
): void {
  activeAccountType = accountType ?? null;
}

export function shouldDeliverOnThisDevice(
  data?: Record<string, unknown> | null
): boolean {
  return shouldDeliverNotification(activeAccountType, data);
}
