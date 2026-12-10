/**
 * One report flow for every kind of user-generated content (App Store 1.2).
 * Native pickers on both platforms (they work above modals): ActionSheet on
 * iOS, a two-step Alert on Android (which only shows 3 buttons). After a
 * report the user is offered an immediate block.
 */
import { ActionSheetIOS, Alert, Platform } from "react-native";
import { blockUserById, reportContentById, type ReportContentType } from "../settings/api/privacyApi";

const REASON_KEYS = ["harassment", "spam", "inappropriate", "fakeAccount", "other"] as const;
type ReasonKey = (typeof REASON_KEYS)[number];

type T = (key: string, opts?: Record<string, unknown>) => string;

export type ReportTarget = {
  /** The person who authored the content. Reports without one can't be filed. */
  userId: string;
  userName?: string;
  content?: { type: ReportContentType; id?: string; conversationId?: string };
};

const REASON_DEFAULTS: Record<ReasonKey, string> = {
  harassment: "Harassment or bullying",
  spam: "Spam or scam",
  inappropriate: "Inappropriate content",
  fakeAccount: "Fake account",
  other: "Other",
};

function reasonLabel(t: T, key: ReasonKey): string {
  return t(`chats.room.reportReasons.${key}`, { defaultValue: REASON_DEFAULTS[key] });
}

export function promptReport(
  t: T,
  target: ReportTarget,
  opts?: { onBlocked?: () => void }
): void {
  if (!target.userId) return;
  const name = target.userName?.trim() || t("chats.room.defaultUserName", { defaultValue: "this user" });

  const submit = async (key: ReasonKey) => {
    try {
      await reportContentById({
        userId: target.userId,
        reason: reasonLabel(t, key),
        content: target.content,
      });
    } catch (err: any) {
      Alert.alert(
        t("common.error", { defaultValue: "Error" }),
        err?.response?.data?.error ?? t("chats.room.alerts.reportFailedBody", { defaultValue: "Could not submit report." })
      );
      return;
    }
    Alert.alert(
      t("chats.room.alerts.reportSubmittedTitle", { defaultValue: "Report submitted" }),
      t("safety.reportSubmittedBody", {
        defaultValue:
          "Thank you. Our team reviews every report and acts within 24 hours, removing anything that breaks our rules.",
      }),
      [
        { text: t("common.done", { defaultValue: "Done" }), style: "cancel" },
        {
          text: t("safety.blockUser", { defaultValue: "Block {{name}}", name }),
          style: "destructive",
          onPress: async () => {
            try {
              await blockUserById(target.userId, "Reported content");
              opts?.onBlocked?.();
            } catch {
              Alert.alert(
                t("common.error", { defaultValue: "Error" }),
                t("chats.room.alerts.blockFailedBody", { defaultValue: "Could not block this user." })
              );
            }
          },
        },
      ]
    );
  };

  const title = t("chats.room.alerts.reportReasonTitle", { defaultValue: "Report reason" });
  const cancel = t("common.cancel", { defaultValue: "Cancel" });

  if (Platform.OS === "ios") {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...REASON_KEYS.map((k) => reasonLabel(t, k)), cancel],
        cancelButtonIndex: REASON_KEYS.length,
      },
      (idx) => {
        if (idx < REASON_KEYS.length) void submit(REASON_KEYS[idx]);
      }
    );
    return;
  }

  const more = () =>
    Alert.alert(title, "", [
      { text: reasonLabel(t, "inappropriate"), onPress: () => void submit("inappropriate") },
      { text: reasonLabel(t, "fakeAccount"), onPress: () => void submit("fakeAccount") },
      { text: reasonLabel(t, "other"), onPress: () => void submit("other") },
    ]);
  Alert.alert(title, "", [
    { text: reasonLabel(t, "harassment"), onPress: () => void submit("harassment") },
    { text: reasonLabel(t, "spam"), onPress: () => void submit("spam") },
    { text: t("safety.moreReasons", { defaultValue: "More…" }), onPress: more },
  ]);
}
