/**
 * "..." menu for a person's profile: Report or Block (App Store 1.2).
 * Native ActionSheet on iOS, Alert on Android. Both go through the shared
 * report and block flows so the confirm copy and cache refresh stay identical.
 */
import { ActionSheetIOS, Alert, Platform } from "react-native";
import type { QueryClient } from "@tanstack/react-query";
import { confirmBlock, refreshBlockState } from "./blockContact";
import { promptReport } from "./promptReport";

type T = (key: string, opts?: Record<string, unknown>) => string;

export function promptUserSafetyMenu(
  t: T,
  queryClient: QueryClient,
  target: { userId: string; name?: string },
  opts?: { includeReport?: boolean }
): void {
  if (!target.userId) return;
  const name = target.name?.trim() || t("chats.room.defaultUserName", { defaultValue: "this user" });
  const includeReport = opts?.includeReport !== false;
  const report = () =>
    promptReport(
      t,
      { userId: target.userId, userName: name, content: { type: "profile", id: target.userId } },
      { onBlocked: () => refreshBlockState(queryClient) }
    );
  const block = () => confirmBlock(t, queryClient, { userId: target.userId, name });

  const reportLabel = t("friends.reportUser", { defaultValue: "Report User" });
  const blockLabel = t("friends.blockUser", { defaultValue: "Block User" });
  const cancel = t("common.cancel", { defaultValue: "Cancel" });

  if (Platform.OS === "ios") {
    const labels = includeReport ? [reportLabel, blockLabel] : [blockLabel];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: name,
        options: [...labels, cancel],
        cancelButtonIndex: labels.length,
        destructiveButtonIndex: labels.length - 1,
      },
      (idx) => {
        if (includeReport && idx === 0) report();
        else if (idx === labels.length - 1) block();
      }
    );
    return;
  }
  Alert.alert(name, "", [
    ...(includeReport ? [{ text: reportLabel, onPress: report }] : []),
    { text: blockLabel, style: "destructive" as const, onPress: block },
    { text: cancel, style: "cancel" as const },
  ]);
}
