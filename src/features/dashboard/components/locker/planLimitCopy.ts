/**
 * Text for the alerts that touch a storage or plan limit. iOS store builds state the fact only
 * (Apple 3.1.1); refusals written by the server go through `lib/locker/planRefusal`.
 */
import { Platform } from "react-native";
import { canMentionPlanUpgrade } from "../../../../config/storePolicy";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";
import { planSafeServerText } from "../../../../lib/locker/planRefusal";

type Translate = (key: string, options?: Record<string, unknown>) => string;

const pick = (withUpgrade: string, factOnly: string) =>
  canMentionPlanUpgrade(Platform.OS) ? withUpgrade : factOnly;

export const storageFullBody = (t: Translate): string => t(pick("locker.storageFullBody", "locker.storageFullInfo"));

export const gamePlanStorageFullBody = (t: Translate): string =>
  t(pick("calling.gamePlan.storageFullBody", "locker.storageFullInfo"));

export const portfolioLimitBody = (max: number, t: Translate): string =>
  t(pick("profile.featuredMediaLimitBody", "locker.limit.portfolio"), { count: max });

type Usage = { name: string; used: string; quota: string };

export const friendStorageFullBody = (usage: Usage, t: Translate): string =>
  t(pick("friends.uploadForFriend.storageFullBody", "locker.limit.friendStorage"), usage);

export const emailShareStorageFullBody = (usage: Usage, t: Translate): string =>
  t(pick("locker.emailShareStorageFullBody", "locker.limit.friendStorage"), usage);

/** The server rejected live recording during the lesson. */
export const recordingRejectedBody = (reason: string | undefined, t: Translate): string => {
  if (reason !== "plan") return "Recording is not available for this lesson.";
  return canMentionPlanUpgrade(Platform.OS)
    ? "Recording needs Locker & recording (Plus+)."
    : t("storage.recording.notIncluded");
};

export const recordingDownloadBlocked = (t: Translate): string =>
  t(pick("locker.viewer.downloadRequiresPro", "locker.viewer.downloadNotIncluded"));

export function recordingDownloadError(error: unknown, t: Translate): string {
  const fallback = canMentionPlanUpgrade(Platform.OS) ? t("locker.viewer.downloadRequiresPro") : undefined;
  return planSafeServerText(getApiErrorMessage(error, fallback));
}

/**
 * Whether the plan lets this person download recordings; `false` shows `recordingDownloadBlocked`.
 * iOS says "not included in your plan", so it must be known: when the lookup fails there the answer
 * is `null`, the download goes ahead and the server decides.
 */
export async function recordingDownloadAccess(
  fetchPlan: () => Promise<{ entitlements?: unknown }>
): Promise<boolean | null> {
  try {
    const { entitlements } = await fetchPlan();
    return (entitlements as { recordingDownloadEnabled?: boolean } | undefined)?.recordingDownloadEnabled === true;
  } catch {
    return canMentionPlanUpgrade(Platform.OS) ? false : null;
  }
}
