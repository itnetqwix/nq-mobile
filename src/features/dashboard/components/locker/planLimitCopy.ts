/**
 * Text for the two locker alerts that touch the plan: no space for an upload, and a recording that
 * the plan does not let you download. iOS store builds state the fact only (Apple 3.1.1).
 */
import { Platform } from "react-native";
import { canMentionPlanUpgrade } from "../../../../config/storePolicy";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";

type Translate = (key: string) => string;

export const storageFullBody = (t: Translate): string =>
  t(canMentionPlanUpgrade(Platform.OS) ? "locker.storageFullBody" : "locker.storageFullInfo");

export const recordingDownloadBlocked = (t: Translate): string =>
  t(canMentionPlanUpgrade(Platform.OS) ? "locker.viewer.downloadRequiresPro" : "locker.viewer.downloadNotIncluded");

/** The server's plan refusals (403) tell people to upgrade; iOS shows its own text for those. */
export function recordingDownloadError(error: unknown, t: Translate): string {
  if (canMentionPlanUpgrade(Platform.OS)) return getApiErrorMessage(error, t("locker.viewer.downloadRequiresPro"));
  const message = getApiErrorMessage(error);
  return /\bupgrade\b/i.test(message) ? t("locker.viewer.downloadNotIncluded") : message;
}
