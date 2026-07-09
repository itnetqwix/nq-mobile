import { Alert } from "react-native";
import type { TFunction } from "i18next";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { formatStorageGb } from "../../lib/storageLimits";
import type { FriendUploadStorageInfo } from "../friends/friendUploadStorageLogic";
import { wouldExceedFriendStorage } from "../friends/friendUploadStorageLogic";
import { emailShareNeedsStorageCheck } from "./emailShareStorageLogic";

export type { EmailShareRecipientType } from "./emailShareStorageLogic";
export { emailShareNeedsStorageCheck } from "./emailShareStorageLogic";

export type EmailSharePreview = {
  email: string;
  recipientType: import("./emailShareStorageLogic").EmailShareRecipientType;
  recipientName?: string;
  storage?: FriendUploadStorageInfo;
  canAcceptUpload: boolean;
  message: string;
};

export async function fetchEmailSharePreview(
  email: string,
  fileSizeBytes?: number
): Promise<EmailSharePreview> {
  const res = await apiClient.post(API_ROUTES.storage.emailSharePreview, {
    email,
    ...(fileSizeBytes != null && fileSizeBytes > 0 ? { fileSizeBytes } : {}),
  });
  return (res.data?.data ?? res.data) as EmailSharePreview;
}

export async function assertEmailShareFitsStorage(args: {
  email: string;
  additionalBytes: number;
  t: TFunction;
}): Promise<boolean> {
  if (!args.email.trim()) return false;
  try {
    const preview = await fetchEmailSharePreview(args.email, args.additionalBytes);
    if (preview.canAcceptUpload) return true;

    if (preview.recipientType === "self") {
      Alert.alert(
        args.t("locker.emailShareSelfTitle", {
          defaultValue: "Can't share to yourself",
        }),
        args.t("locker.emailShareSelfBody", {
          defaultValue: "Enter someone else's email to share this clip.",
        })
      );
      return false;
    }

    if (preview.recipientType === "existing_user" && preview.storage) {
      const name = preview.recipientName || preview.email;
      Alert.alert(
        args.t("locker.emailShareStorageFullTitle", {
          name,
          defaultValue: "{{name}}'s storage is full",
        }),
        args.t("locker.emailShareStorageFullBody", {
          name,
          used: formatStorageGb(preview.storage.usedBytes),
          quota: formatStorageGb(preview.storage.quotaBytes),
          defaultValue:
            "{{name}} has used {{used}} of {{quota}}. They need to free space or upgrade before you can share.",
        })
      );
      return false;
    }

    Alert.alert(
      args.t("locker.uploadFailedTitle"),
      preview.message || args.t("locker.uploadFailedGeneric", { defaultValue: "Upload could not start." })
    );
    return false;
  } catch {
    return true;
  }
}

export function emailShareStorageWouldOverflow(
  storage: Pick<FriendUploadStorageInfo, "usedBytes" | "quotaBytes">,
  additionalBytes: number
): boolean {
  return wouldExceedFriendStorage(storage, additionalBytes);
}
