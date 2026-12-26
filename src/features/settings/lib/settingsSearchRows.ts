import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import type { IconName } from "@/components/ui";
import { openHomeStackScreen, openShellSurface } from "../../../navigation/openShellSurface";
import type { MenuStackParamList, ShellSurfaceRouteId } from "../../../navigation/types";
import type { SettingsSectionId } from "./groupSettingsSearch";

export type SettingsSearchRow = {
  key: string;
  section: SettingsSectionId;
  icon: IconName;
  title: string;
  subtitle?: string;
  keywords?: string;
  interactive?: boolean;
  onPress: () => void;
};

export type SettingsSearchRowDeps = {
  t: TFunction;
  navigation: NativeStackNavigationProp<MenuStackParamList>;
  isTrainer: boolean;
  unlockLabel: string;
  tzDraft: string;
  openShell: (id: ShellSurfaceRouteId) => void;
  openDashboard: (featureId: "contact-us" | "about-us" | "faq") => void;
  revealSection: (section: SettingsSectionId) => void;
  openTimeZone: () => void;
  openFeedback: () => void;
  handleDeleteAccount: () => void;
};

/** Every searchable settings row with its section, keywords and tap action. */
export function buildSettingsSearchRows({
  t,
  navigation,
  isTrainer,
  unlockLabel,
  tzDraft,
  openShell,
  openDashboard,
  revealSection,
  openTimeZone,
  openFeedback,
  handleDeleteAccount,
}: SettingsSearchRowDeps): SettingsSearchRow[] {
  const rows: SettingsSearchRow[] = [
    {
      key: "editProfile",
      section: "account",
      icon: "create-outline",
      title: t("settings.editProfile"),
      subtitle: t("settings.name"),
      keywords: "profile bio photo username account",
      onPress: () => openShell("editProfile"),
    },
    {
      key: "appUnlock",
      section: "security",
      icon: "finger-print-outline",
      title: t("settings.appUnlockTitle", { label: unlockLabel }),
      subtitle: t("settings.appUnlockSubtitle"),
      keywords: "face id fingerprint biometric unlock security",
      onPress: () => revealSection("security"),
    },
    {
      key: "walletSecurity",
      section: "security",
      icon: "wallet-outline",
      title: t("settings.walletSecurity"),
      keywords: "wallet pin security payment",
      onPress: () =>
        openShellSurface(navigation, { surfaceId: "wallet", walletScreen: "WalletSecurity" }),
    },
    {
      key: "activeSessions",
      section: "security",
      icon: "phone-portrait-outline",
      title: t("settings.activeSessions"),
      subtitle: t("settings.activeSessionsSubtitle"),
      keywords: "devices login sessions security sign out remote revoke logout browsers",
      onPress: () => openHomeStackScreen(navigation, "ActiveSessions"),
    },
    {
      key: "keepOtherDevices",
      section: "security",
      icon: "phone-landscape-outline",
      title: t("settings.keepOtherDevices", {
        defaultValue: "Keep me signed in on other devices",
      }),
      subtitle: t("settings.keepOtherDevicesSubtitle", {
        defaultValue:
          "Off = signing in here ends sessions on your other phones and browsers",
      }),
      keywords: "devices keep signed in other logout multi device",
      onPress: () => revealSection("security"),
    },
    {
      key: "notificationPreferences",
      section: "notifications",
      icon: "notifications-circle-outline",
      title: t("settings.notificationPreferencesTitle", { defaultValue: "Notification preferences" }),
      subtitle: t("settings.notificationPreferencesHint", {
        defaultValue: "Categories, channels, mute, quiet hours",
      }),
      keywords: "notification reminders sms email push",
      onPress: () => openHomeStackScreen(navigation, "NotificationPreferences"),
    },
    {
      key: "privateAccount",
      section: "privacy",
      icon: "eye-off-outline",
      title: t("settings.privateAccount"),
      keywords: "privacy private profile",
      onPress: () => revealSection("privacy"),
    },
    {
      key: "blockedUsers",
      section: "privacy",
      icon: "ban-outline",
      title: t("settings.blockedAccounts", { defaultValue: "Blocked accounts" }),
      subtitle: t("settings.blockedAccountsSubtitle", {
        defaultValue: "Review or unblock people you've blocked.",
      }),
      keywords: "block blocked users community safety",
      onPress: () => openHomeStackScreen(navigation, "BlockedUsers"),
    },
    {
      key: "timezone",
      section: "regional",
      icon: "globe-outline",
      title: t("settings.timezone"),
      subtitle: tzDraft,
      keywords: "timezone region country time",
      onPress: () => openTimeZone(),
    },
    {
      key: "faq",
      section: "help",
      icon: "help-circle-outline",
      title: t("settings.faq"),
      keywords: "faq help docs support questions answers",
      onPress: () => openDashboard("faq"),
    },
    {
      key: "supportChat",
      section: "help",
      icon: "chatbubble-ellipses-outline",
      title: t("account.support", { defaultValue: "Chat with support" }),
      keywords: "support chat help agent talk",
      onPress: () => openShell("supportChat"),
    },
    {
      key: "contact",
      section: "help",
      icon: "mail-outline",
      title: t("settings.contactUs"),
      keywords: "support help contact email write us",
      onPress: () => openDashboard("contact-us"),
    },
    {
      key: "reportIssue",
      section: "help",
      icon: "alert-circle-outline",
      title: t("account.reportIssue", { defaultValue: "Report a problem" }),
      keywords: "report issue problem bug broken",
      onPress: () => openShell("reportIssue"),
    },
    {
      key: "feedback",
      section: "help",
      icon: "chatbubble-outline",
      title: t("settings.shareFeedback"),
      keywords: "feedback idea suggestion",
      onPress: () => openFeedback(),
    },
    {
      key: "about",
      section: "legal",
      icon: "information-circle-outline",
      title: t("settings.aboutUs", { defaultValue: "About NetQwix" }),
      keywords: "about company team mission",
      onPress: () => openDashboard("about-us"),
    },
    {
      key: "terms",
      section: "legal",
      icon: "reader-outline",
      title: t("settings.termsConditions"),
      keywords: "terms conditions legal tos",
      onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "terms" }),
    },
    {
      key: "privacyPolicy",
      section: "legal",
      icon: "shield-checkmark-outline",
      title: t("settings.privacyPolicy"),
      keywords: "privacy policy data legal",
      onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "privacy" }),
    },
    {
      key: "delete",
      section: "danger",
      icon: "trash-outline",
      title: t("settings.deleteAccount"),
      subtitle: t("settings.deleteAccountSubtitle"),
      keywords: "delete account remove danger",
      onPress: handleDeleteAccount,
    },
  ];
  rows.push(
    {
      key: "readReceipts",
      section: "privacy",
      icon: "checkmark-done-outline",
      title: t("settings.readReceipts", { defaultValue: "Read receipts" }),
      keywords: "read receipts blue tick seen messages privacy",
      onPress: () => revealSection("privacy"),
    },
    {
      key: "showLastActive",
      section: "privacy",
      icon: "time-outline",
      title: t("settings.showLastActive", { defaultValue: "Show last active" }),
      keywords: "last seen online status privacy visibility",
      onPress: () => revealSection("privacy"),
    },
    {
      key: "showOnlineStatus",
      section: "privacy",
      icon: "radio-button-on-outline",
      title: t("settings.showOnlineStatus", { defaultValue: "Show online status" }),
      keywords: "presence green dot online privacy visibility",
      onPress: () => revealSection("privacy"),
    },
    {
      key: "communitySearch",
      section: "privacy",
      icon: "search-outline",
      title: t("settings.showInCommunitySearch", { defaultValue: "Show in community search" }),
      keywords: "community discoverable find profile privacy",
      onPress: () => revealSection("privacy"),
    },
    {
      key: "messageRequests",
      section: "privacy",
      icon: "chatbox-ellipses-outline",
      title: t("settings.allowMessageRequests", {
        defaultValue: "Allow message requests from non-friends",
      }),
      keywords: "dm direct message requests strangers chat privacy",
      onPress: () => revealSection("privacy"),
    },
    {
      key: "exportData",
      section: "privacy",
      icon: "cloud-download-outline",
      title: t("settings.exportMyData", { defaultValue: "Export my data" }),
      keywords: "export download data gdpr archive",
      onPress: () => openHomeStackScreen(navigation, "DataExport"),
    },
    {
      key: "friendViewClips",
      section: "friendSharing",
      icon: "videocam-outline",
      title: t("friends.privacy.allowViewMyClips", {
        defaultValue: "Allow friends to view my clips",
      }),
      keywords: "friends clips videos share view content",
      onPress: () => revealSection("friendSharing"),
    },
    {
      key: "friendUpload",
      section: "friendSharing",
      icon: "cloud-upload-outline",
      title: t("friends.privacy.allowUploadToMe", {
        defaultValue: "Allow friends to upload Videos to my account",
      }),
      keywords: "friends upload videos storage share content",
      onPress: () => revealSection("friendSharing"),
    },
    {
      key: "theme",
      section: "appearance",
      icon: "moon-outline",
      title: t("settings.appearance"),
      keywords: "theme dark light mode system appearance color",
      onPress: () => revealSection("appearance"),
    },
    {
      key: "haptics",
      section: "appearance",
      icon: "phone-portrait-outline",
      title: t("settings.hapticFeedback"),
      keywords: "haptic vibration feedback",
      onPress: () => revealSection("appearance"),
    },
    {
      key: "zizzy",
      section: "appearance",
      icon: "sparkles-outline",
      title: t("settings.zizzyHelper"),
      keywords: "zizzy assistant helper chatbot ai hide fab",
      onPress: () => revealSection("appearance"),
    },
    {
      key: "storagePlan",
      section: "storage",
      icon: "cloud-outline",
      title: t("settings.storagePlan"),
      keywords: "storage plan space quota upgrade",
      onPress: () => openHomeStackScreen(navigation, "StoragePlan"),
    }
  );
  if (isTrainer) {
    rows.push({
      key: "schedule",
      section: "expert",
      icon: "calendar-outline",
      title: t("settings.mySchedule"),
      keywords: "trainer schedule availability slots",
      onPress: () => openShell("trainerSchedule"),
    });
    rows.push({
      key: "twoFactor",
      section: "privacy",
      icon: "shield-checkmark-outline",
      title: t("settings.twoFactor", { defaultValue: "Two-factor authentication" }),
      subtitle: t("settings.twoFactorSubtitle", {
        defaultValue: "Ask for an authenticator-app code when you sign in.",
      }),
      keywords: "2fa otp auth security trainer",
      onPress: () => openHomeStackScreen(navigation, "TwoFactor"),
    });
  }
  return rows;
}
