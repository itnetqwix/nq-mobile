import { Alert } from "react-native";
import type { TFunction } from "i18next";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { friendStorageFullBody } from "../dashboard/components/locker/planLimitCopy";
import { formatStorageGb } from "../../lib/storageLimits";
import {
  type FriendUploadStorageInfo,
  wouldExceedFriendStorage,
} from "./friendUploadStorageLogic";

export type { FriendUploadStorageInfo } from "./friendUploadStorageLogic";
export { friendStorageUsagePercent, wouldExceedFriendStorage } from "./friendUploadStorageLogic";

export async function fetchFriendUploadStorage(
  friendId: string
): Promise<FriendUploadStorageInfo> {
  const res = await apiClient.get(API_ROUTES.user.friendUploadStorage(friendId));
  return (res.data?.data ?? res.data) as FriendUploadStorageInfo;
}

export async function assertFriendUploadFitsStorage(args: {
  friendId: string;
  friendName: string;
  additionalBytes: number;
  t: TFunction;
}): Promise<boolean> {
  if (args.additionalBytes <= 0) return true;
  try {
    const storage = await fetchFriendUploadStorage(args.friendId);
    if (!wouldExceedFriendStorage(storage, args.additionalBytes)) {
      return true;
    }
    Alert.alert(
      args.t("friends.uploadForFriend.storageFullTitle", {
        name: args.friendName,
        defaultValue: "{{name}}'s storage is full",
      }),
      friendStorageFullBody(
        {
          name: args.friendName,
          used: formatStorageGb(storage.usedBytes),
          quota: formatStorageGb(storage.quotaBytes),
        },
        args.t
      )
    );
    return false;
  } catch {
    return true;
  }
}
