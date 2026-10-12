import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";

export type WakeUpStartResult = { accountId?: string; otp?: { target?: string } } | undefined;

/** Ask the server to send a verification code to a paused account's email/phone. */
export async function requestWakeUpCode(contact: string, channel: string): Promise<WakeUpStartResult> {
  const res = await apiClient.post(API_ROUTES.auth.wakeUpStart, { contact, channel });
  return res.data?.data ?? res.data;
}

export async function submitWakeUpCode(accountId: string, code: string): Promise<void> {
  await apiClient.post(API_ROUTES.auth.wakeUpConfirm, { accountId, code });
}
