import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  ScrollView,
  type LayoutChangeEvent,
} from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Avatar, AppText, Card, InlineSavedIndicator, ListRow, ScreenContainer, SearchBar, SectionHeader, SegmentedControl, SettingsAccordion, SettingsSectionSkeleton, SkeletonGroup, TimeZoneSearchModal } from "../../../components/ui";
import { notify } from "../../../lib/ui/notify";
import { useInlineSaved } from "../../../lib/forms/useInlineSaved";
import { FeedbackSheet } from "../../feedback/FeedbackSheet";
import { DEVDUDES_LABEL, DEVDUDES_URL, WEB_APP_ORIGIN } from "../../../config/env";
import { AccountType } from "../../../constants/accountType";
import { WebRoutes } from "../../../constants/webRoutes";
import type { MenuStackParamList, ShellSurfaceRouteId } from "../../../navigation/types";
import { openHomeStackScreen, openShellSurface } from "../../../navigation/openShellSurface";
import { space, typography, useThemeColors } from "../../../theme";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../../lib/queryKeys";
import { useTheme, type ThemeMode } from "../../../theme/ThemeContext";
import { areHapticsEnabled, haptics, setHapticsEnabled } from "../../../lib/haptics";
import { revokeAllAuthSessions } from "../../auth/api/authSessionsApi";
import { useAuth } from "../../auth/context/AuthContext";
import {
  biometricLabel,
  isAppUnlockEnabled,
  setAppUnlockEnabled,
} from "../../auth/security/appUnlock";
import {
  getKeepOtherDevicesSignedIn,
  setKeepOtherDevicesSignedIn,
} from "../../auth/session/keepOtherDevices";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import {
  patchUserNotificationSettings,
  fetchFriends,
  fetchStorageInfo,
  postAccountPrivacy,
  putProfile,
  readNotificationPrefs,
  type UserNotificationPrefs,
} from "../../home/api/homeApi";
import { setReadReceiptsEnabled } from "../../chats/api/chatActionsApi";
import {
  readProfileVisibility,
  readFriendContentSettings,
  updateFriendContentSettings,
  updatePerFriendContentSettings,
  updateProfileVisibility,
  type FriendContentSettings,
  type ProfileVisibility,
} from "../../settings/api/privacyApi";
import { resetCoachMarks, ProfileCompletionPill } from "../../onboarding";
import { useTour } from "../../onboarding/tour";
import { fuzzySearch } from "../../../lib/search/fuzzyMatch";
import { useDebouncedValue } from "../../../lib/search/useDebouncedValue";
import { Icon, type IconName } from "@/components/ui";
import { useSettingsStyles } from "./settingsStyles";
import {
  groupSettingsSearch,
  type SettingsSectionId,
} from "../../settings/lib/groupSettingsSearch";
import { AccountShortcuts } from "../../account/components/AccountShortcuts";

type SettingsScreenProps = {
  /** "account" is the Account tab: same settings plus "My content" shortcuts and an Account title. */
  variant?: "settings" | "account";
};

export function SettingsScreen({ variant = "settings" }: SettingsScreenProps = {}) {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const styles = useSettingsStyles();
  const navigation = useNavigation<NativeStackNavigationProp<MenuStackParamList>>();

  const defaultTz = "America/New_York";

  /**
   * Replay-tour state — when set, mounts {@link OnboardingWalkthrough} in
   * `forceOpen` mode (it normally suppresses itself for returning users).
   * Closing the modal resets this and also clears the coach-mark "seen"
   * map so the user can re-discover the in-place hints.
   */
  const { replay: replayTour } = useTour();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const closeFeedback = useCallback(() => setFeedbackOpen(false), []);

  const openShell = useCallback(
    (id: ShellSurfaceRouteId) => {
      openShellSurface(navigation, { surfaceId: id });
    },
    [navigation]
  );

  const openDashboard = useCallback(
    (featureId: "contact-us" | "about-us" | "faq") => {
      navigation.navigate("DashboardFeature", { featureId });
    },
    [navigation]
  );

  const { mode: themeMode, setMode: setThemeMode } = useTheme();
  const { user, accountType, signOut, patchUser } = useAuth();
  const name = (user?.fullname as string) || (user?.fullName as string) || t("settings.defaultUser");
  const email = (user?.email as string) ?? "";
  const isTrainer = accountType === AccountType.TRAINER;

  const queryClient = useQueryClient();

  const walletQuery = useQuery({
    queryKey: queryKeys.wallet.balance,
    queryFn: async () => {
      const { fetchWalletBalance } = await import("../../wallet/walletApi");
      return fetchWalletBalance();
    },
    staleTime: 60_000,
  });
  const walletBalance = walletQuery.data?.balances?.available ?? 0;

  const pointsQuery = useQuery({
    queryKey: queryKeys.points.balance,
    queryFn: async () => {
      const { fetchPointsBalance } = await import("../../points/api/pointsApi");
      return fetchPointsBalance();
    },
    staleTime: 60_000,
  });
  const pointsBalance = pointsQuery.data?.balance ?? 0;

  const storageQuery = useQuery({
    queryKey: queryKeys.storage.info,
    queryFn: fetchStorageInfo,
    staleTime: 60_000,
  });
  const storagePlanLabel = storageQuery.data?.planLabel ?? "Free";

  const [tzDraft, setTzDraft] = useState(defaultTz);
  const [tzOpen, setTzOpen] = useState(false);
  const [regionalBusy, setRegionalBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    setTzDraft(
      typeof user.time_zone === "string" && user.time_zone.trim()
        ? (user.time_zone as string).trim()
        : defaultTz
    );
  }, [user]);

  /** Timezone applies immediately; revert the draft if the save fails. */
  const saveRegional = async (nextRaw: string) => {
    if (!accountType) {
      Alert.alert(t("settings.regionalError"), t("settings.notSignedIn"));
      return;
    }
    const role = accountType === AccountType.TRAINER ? "Trainer" : "Trainee";
    const previous = tzDraft;
    const nextTz = nextRaw.trim() || defaultTz;
    if (nextTz === previous) return;
    setTzDraft(nextTz);
    setRegionalBusy(true);
    try {
      await putProfile(role, { time_zone: nextTz });
      patchUser({ time_zone: nextTz });
      notify.success(t("settings.regionalSavedBody"));
    } catch (e) {
      setTzDraft(previous);
      Alert.alert(t("settings.regionalError"), getApiErrorMessage(e));
    } finally {
      setRegionalBusy(false);
    }
  };

  const [isPrivate, setIsPrivate] = useState(Boolean(user?.isPrivate));
  const [notif, setNotif] = useState<UserNotificationPrefs>(() => readNotificationPrefs(user));
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [readReceipts, setReadReceipts] = useState(
    (user as any)?.privacy?.read_receipts_enabled !== false
  );
  const [readReceiptsBusy, setReadReceiptsBusy] = useState(false);
  const [notifBusy, setNotifBusy] = useState<string | null>(null);
  const [appUnlockOn, setAppUnlockOn] = useState(false);
  const [unlockLabel, setUnlockLabel] = useState(() => t("settings.biometricsDefault"));
  const [keepOtherDevices, setKeepOtherDevices] = useState(false);
  const [visibility, setVisibility] = useState<ProfileVisibility>(() =>
    readProfileVisibility(user as Record<string, unknown> | null)
  );
  const [visibilityBusy, setVisibilityBusy] = useState<keyof ProfileVisibility | null>(null);
  const [friendContent, setFriendContent] = useState<FriendContentSettings>(() =>
    readFriendContentSettings(user as Record<string, unknown> | null)
  );
  const [friendContentBusy, setFriendContentBusy] = useState<string | null>(null);
  const [friendsForOverrides, setFriendsForOverrides] = useState<any[]>([]);
  const [settingsSearch, setSettingsSearch] = useState("");
  const debouncedSettingsSearch = useDebouncedValue(settingsSearch, 280);
  const [hapticsOn, setHapticsOn] = useState(areHapticsEnabled());

  useEffect(() => {
    void isAppUnlockEnabled().then(setAppUnlockOn);
    void biometricLabel().then(setUnlockLabel);
    void getKeepOtherDevicesSignedIn().then(setKeepOtherDevices);
  }, []);

  useEffect(() => {
    setIsPrivate(Boolean(user?.isPrivate));
    setNotif(readNotificationPrefs(user));
    setVisibility(readProfileVisibility(user as Record<string, unknown> | null));
    setFriendContent(readFriendContentSettings(user as Record<string, unknown> | null));
  }, [user]);

  useEffect(() => {
    void fetchFriends()
      .then(setFriendsForOverrides)
      .catch(() => setFriendsForOverrides([]));
  }, []);

  /**
   * Tracks transient "Saved ✓" pills next to each toggle so the user
   * sees an in-place confirmation instead of a noisy toast every time
   * they flip a switch.
   */
  const saved = useInlineSaved();

  const handleVisibilityToggle = async (key: keyof ProfileVisibility, value: boolean) => {
    const prev = visibility;
    const next = { ...visibility, [key]: value };
    setVisibility(next);
    setVisibilityBusy(key);
    try {
      const result = await updateProfileVisibility({ [key]: value });
      const merged = { ...next, ...result };
      setVisibility(merged);
      patchUser({ privacy_visibility: merged } as Record<string, unknown>);
      saved.ping(`visibility.${key}`);
    } catch (e: any) {
      setVisibility(prev);
      saved.fail(`visibility.${key}`);
      Alert.alert(
        t("settings.privacyAlertTitle"),
        e?.message ?? t("settings.privacyUpdateError")
      );
    } finally {
      setVisibilityBusy(null);
    }
  };

  const handleFriendContentToggle = async (
    key: "allow_friends_view_my_clips" | "allow_friends_upload_to_me",
    value: boolean
  ) => {
    const prev = friendContent;
    const next = { ...friendContent, [key]: value };
    setFriendContent(next);
    setFriendContentBusy(key);
    try {
      const result = await updateFriendContentSettings({ [key]: value });
      setFriendContent(result);
      patchUser({ friend_content_settings: result } as Record<string, unknown>);
      saved.ping(`friendContent.${key}`);
    } catch (e) {
      setFriendContent(prev);
      saved.fail(`friendContent.${key}`);
      Alert.alert(t("settings.privacyAlertTitle"), getApiErrorMessage(e));
    } finally {
      setFriendContentBusy(null);
    }
  };

  const handlePerFriendContentToggle = async (
    friendId: string,
    key: "allow_view_clips" | "allow_upload",
    value: boolean
  ) => {
    const busyKey = `friendContent.${friendId}.${key}`;
    setFriendContentBusy(busyKey);
    try {
      const result = await updatePerFriendContentSettings(friendId, { [key]: value });
      setFriendContent(result);
      patchUser({ friend_content_settings: result } as Record<string, unknown>);
      saved.ping(busyKey);
    } catch (e) {
      saved.fail(busyKey);
      Alert.alert(t("settings.privacyAlertTitle"), getApiErrorMessage(e));
    } finally {
      setFriendContentBusy(null);
    }
  };

  const openWeb = useCallback(async (path: string) => {
    const url = `${WEB_APP_ORIGIN.replace(/\/$/, "")}${path}`;
    const supported = await Linking.canOpenURL(url);
    if (supported) await Linking.openURL(url);
    else Alert.alert(t("settings.linkOpenErrorTitle"), url);
  }, [t]);

  const handlePrivacy = async (next: boolean) => {
    setIsPrivate(next);
    setPrivacyBusy(true);
    try {
      await postAccountPrivacy(next);
      patchUser({ isPrivate: next });
      saved.ping("privateAccount");
    } catch (e: any) {
      setIsPrivate(!next);
      saved.fail("privateAccount");
      Alert.alert(
        t("settings.privacyAlertTitle"),
        e?.message ?? t("settings.privacyUpdateError")
      );
    } finally {
      setPrivacyBusy(false);
    }
  };

  const handleNotifToggle = async (
    category: "promotional" | "transactional",
    channel: "email" | "sms",
    value: boolean
  ) => {
    const key = `${category}.${channel}`;
    const prev = notif;
    const updated: UserNotificationPrefs = {
      ...notif,
      [category]: { ...notif[category], [channel]: value },
    };
    setNotif(updated);
    setNotifBusy(key);
    try {
      await patchUserNotificationSettings(updated);
      patchUser({ notifications: updated });
      saved.ping(`notif.${key}`);
    } catch (e: any) {
      setNotif(prev);
      saved.fail(`notif.${key}`);
      Alert.alert(
        t("settings.notificationsAlertTitle"),
        e?.message ?? t("settings.notificationsUpdateError")
      );
    } finally {
      setNotifBusy(null);
    }
  };

  const handleSignOut = () => {
    Alert.alert(t("auth.signOut"), t("auth.signOutConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("auth.signOut"),
        style: "destructive",
        onPress: () => signOut(),
      },
    ]);
  };

  const handleSignOutAll = () => {
    Alert.alert(t("auth.signOutAll"), t("auth.signOutAllConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("auth.signOutAll"),
        style: "destructive",
        onPress: async () => {
          try {
            await revokeAllAuthSessions();
          } catch (e) {
            Alert.alert(t("auth.signOutAll"), getApiErrorMessage(e, t("auth.signOutAll")));
          } finally {
            await signOut();
          }
        },
      },
    ]);
  };

  /**
   * Two-step confirmation — first a warning, then a final destructive
   * confirmation. We don't ask for typed-text confirmation here because the
   * sign-in-required flow already gates it, but the second alert is
   * intentionally explicit about consequences.
   */
  /**
   * Routes to the OTP-gated delete flow (Phase 2 item 15). The legacy
   * `requestAccountDeletion()` is left intact in `accountDeletionApi.ts`
   * for any tests / dev tools that still call it directly.
   */
  const handleDeleteAccount = () => {
    openShell("deleteAccount");
  };

  const handleHibernateAccount = () => {
    openShell("hibernateAccount");
  };

  const supportRows = useMemo(() => {
    const rows: { icon: IconName; label: string; onPress: () => void }[] = [
      {
        icon: "document-text-outline",
        label: t("settings.helpPolicies"),
        onPress: () => void openWeb(WebRoutes.dashboardContactUs),
      },
      {
        icon: "shield-checkmark-outline",
        label: t("settings.privacyPolicy"),
        onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "privacy" }),
      },
      {
        icon: "reader-outline",
        label: t("settings.termsConditions"),
        onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "terms" }),
      },
      {
        icon: "calendar-outline",
        label: t("settings.cancellationPolicy"),
        onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "cancellation" }),
      },
      {
        icon: "cash-outline",
        label: t("settings.refundPolicy"),
        onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "refund" }),
      },
      {
        icon: "finger-print-outline",
        label: t("settings.cookiePolicy", { defaultValue: "Cookie policy" }),
        onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "cookies" }),
      },
    ];
    if (isTrainer) {
      rows.push({
        icon: "card-outline",
        label: t("settings.trainerProfileBilling"),
        onPress: () => openShellSurface(navigation, { surfaceId: "wallet" }),
      });
    }
    rows.push({
      icon: "person-add-outline",
      label: t("settings.inviteFriends"),
      onPress: () => openShell("invite"),
    });
    /**
     * Replay onboarding — runs the full modal tour again. Coach marks
     * fire automatically the first time the user lands on a screen, so
     * this is an opt-in for users who want the higher-level tour back.
     */
    rows.push({
      icon: "play-circle-outline",
      label: t("settings.replayTour", { defaultValue: "Replay onboarding tour" }),
      onPress: () => {
        // Tour spotlights the Locker on Home — go there first, then start.
        void resetCoachMarks();
        navigation.getParent()?.navigate("Home" as never);
        setTimeout(replayTour, 600);
      },
    });
    return rows;
  }, [isTrainer, openWeb, openDashboard, openShell, t, navigation, replayTour]);

  const sectionLabel = (id: SettingsSectionId): string => {
    switch (id) {
      case "expert":
        return t("settings.expertTools", { defaultValue: "Expert settings" });
      case "account":
        return t("settings.accountSection", { defaultValue: "Account" });
      case "security":
        return t("settings.security");
      case "privacy":
        return t("settings.privacy");
      case "friendSharing":
        return t("friends.privacy.title", { defaultValue: "Friend content sharing" });
      case "notifications":
        return t("settings.notificationsHeader", { defaultValue: "Notifications" });
      case "appearance":
        return t("settings.appearance");
      case "storage":
        return t("settings.storage");
      case "regional":
        return t("settings.regionalTitle");
      case "support":
        return t("settings.legalMore", { defaultValue: "Legal & more" });
      case "danger":
        return t("settings.dangerZone");
    }
  };
  const scrollRef = useRef<ScrollView>(null);
  const sectionY = useRef<Partial<Record<SettingsSectionId, number>>>({});
  const [friendSharingOpen, setFriendSharingOpen] = useState(false);
  const trackSection = (id: SettingsSectionId) => (e: LayoutChangeEvent) => {
    sectionY.current[id] = e.nativeEvent.layout.y;
  };
  /** Leave search mode and scroll the matching section into view. */
  const revealSection = useCallback((section: SettingsSectionId) => {
    setSettingsSearch("");
    if (section === "friendSharing") setFriendSharingOpen(true);
    setTimeout(() => {
      const y = sectionY.current[section];
      if (typeof y === "number") scrollRef.current?.scrollTo({ y: Math.max(0, y - space.md), animated: true });
    }, 180);
  }, []);

  const searchableRows = useMemo(() => {
    const rows: Array<{
      key: string;
      section: SettingsSectionId;
      icon: IconName;
      title: string;
      subtitle?: string;
      keywords?: string;
      interactive?: boolean;
      onPress: () => void;
    }> = [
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
        onPress: () => openShellSurface(navigation, { surfaceId: "wallet" }),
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
        onPress: () => setTzOpen(true),
      },
      {
        key: "contact",
        section: "support",
        icon: "mail-outline",
        title: t("settings.contactUs"),
        keywords: "support help contact",
        onPress: () => openDashboard("contact-us"),
      },
      {
        key: "feedback",
        section: "support",
        icon: "chatbubble-ellipses-outline",
        title: t("settings.shareFeedback"),
        keywords: "feedback bug issue idea suggestion report problem",
        onPress: () => setFeedbackOpen(true),
      },
      {
        key: "faq",
        section: "support",
        icon: "help-circle-outline",
        title: t("settings.faq"),
        keywords: "faq help docs support",
        onPress: () => openDashboard("faq"),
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
          defaultValue: "Extra OTP step for expert accounts on new devices.",
        }),
        keywords: "2fa otp auth security trainer",
        onPress: () => openHomeStackScreen(navigation, "TwoFactor"),
      });
    }
    return rows;
  }, [
    handleDeleteAccount,
    isTrainer,
    navigation,
    openDashboard,
    openShell,
    revealSection,
    t,
    tzDraft,
    unlockLabel,
  ]);

  const searchResults = useMemo(() => {
    const q = debouncedSettingsSearch.trim();
    if (!q) return [];
    return fuzzySearch(
      q,
      searchableRows.map((row) => ({
        item: row,
        fields: [row.title, row.subtitle ?? "", row.keywords ?? ""],
      })),
      { limit: 16, fieldWeights: [1, 0.9, 0.7] }
    ).map((hit) => hit.item)
      .filter((row) => row.interactive !== false);
  }, [searchableRows, debouncedSettingsSearch]);

  const searching = settingsSearch.trim().length > 0;

  const friendOverrideRows = useMemo(() => {
    const q = debouncedSettingsSearch.trim().toLowerCase();
    return friendsForOverrides
      .map((row) => row?.receiverId ?? row?.senderId ?? row)
      .filter(Boolean)
      .filter((row) => {
        if (!q) return true;
        return `${row.fullname ?? row.fullName ?? ""} ${row.email ?? ""}`.toLowerCase().includes(q);
      })
      .slice(0, 8);
  }, [friendsForOverrides, debouncedSettingsSearch]);

  if (!user) {
    return (
      <ScreenContainer scroll padding={0} background={c.surface} clearFloatingTabBar>
        <SkeletonGroup count={4} gap={0} renderRow={() => <SettingsSectionSkeleton rows={4} />} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll scrollRef={scrollRef} padding="md" background={c.surface} clearFloatingTabBar>
      <View style={styles.pageHero}>
        <Text style={styles.pageTitle}>
          {variant === "account"
            ? t("account.pageTitle", { defaultValue: "Account" })
            : t("settings.pageTitle", { defaultValue: "Account Settings" })}
        </Text>
        <Text style={styles.pageSub}>
          {variant === "account"
            ? t("account.pageSub", {
                defaultValue:
                  "Profile, wallet, videos, recordings, and notification preferences.",
              })
            : t("settings.pageSub", {
                defaultValue: "Profile, wallet, privacy, and notification preferences.",
              })}
        </Text>
      </View>

      <SearchBar
        value={settingsSearch}
        onChangeText={setSettingsSearch}
        placeholder={t("settings.searchPlaceholder", { defaultValue: "Search settings" })}
        clearLabel={t("common.clear", { defaultValue: "Clear search" })}
        style={styles.searchWrap}
      />

      {searching ? (
        searchResults.length > 0 ? (
          <>
            <Text style={[typography.caption, { color: c.textMuted, marginBottom: space.sm }]}>
              {t("settings.searchResultsCount", {
                defaultValue: "{{count}} results",
                count: searchResults.length,
              })}
            </Text>
            {groupSettingsSearch(searchResults).map((group) => (
              <View key={group.section} style={{ marginBottom: space.sm }}>
                <SectionHeader label={sectionLabel(group.section)} variant="title" />
                <Card variant="outlined" padding={0} style={styles.sectionCard}>
                  {group.rows.map((row, idx) => (
                    <React.Fragment key={row.key}>
                      {idx > 0 ? <Divider /> : null}
                      <ListRow
                        density="compact"
                        icon={row.icon}
                        title={row.title}
                        subtitle={row.subtitle}
                        onPress={row.onPress}
                      />
                    </React.Fragment>
                  ))}
                </Card>
              </View>
            ))}
          </>
        ) : (
          <View style={{ paddingVertical: space.lg, alignItems: "center" }}>
            <AppText variant="subtitle">
              {t("settings.searchNoResultsTitle", { defaultValue: "No matching settings" })}
            </AppText>
            <AppText
              variant="bodySm"
              tone="muted"
              style={{ marginTop: space.xs, textAlign: "center" }}
            >
              {t("settings.searchNoResults", {
                defaultValue: "Try words like privacy, language, wallet, or notifications.",
              })}
            </AppText>
          </View>
        )
      ) : (
        <>
      {accountType === AccountType.TRAINER ? (
        <View style={{ marginBottom: space.md }}>
          <ProfileCompletionPill allowSnooze={false} />
        </View>
      ) : null}

      <Pressable
        onPress={() => {
          haptics.tap();
          openShell("editProfile");
        }}
      >
        <View style={styles.profileHeroCard}>
          <View style={[styles.profileHeroAccent, { borderColor: c.warning }]} />

          <View style={styles.profileHeroRow}>
            <View style={[styles.profileAvatarRing, { borderColor: c.warning }]}>
              <Avatar name={name} size="xl" user={user as Record<string, unknown>} />
            </View>
            <View style={styles.profileHeroText}>
              <Text style={[styles.profileHeroName, { color: c.text }]} numberOfLines={1}>
                {name}
              </Text>
              <Text style={[styles.profileHeroEmail, { color: c.textMuted }]} numberOfLines={1}>
                {email}
              </Text>
              <View style={styles.profileHeroEditRow}>
                <Text style={[styles.profileHeroEditLabel, { color: c.warning }]}>
                  {t("settings.editProfile", { defaultValue: "Edit profile" })}
                </Text>
                <Icon name="chevron-forward" size={12} color={c.warning} style={{ marginLeft: 2 }} />
              </View>
            </View>
          </View>
        </View>
      </Pressable>

      <View style={styles.balanceRow}>
        <Pressable
          onPress={() => openShell("wallet")}
          style={({ pressed }) => [styles.balanceCard, pressed && styles.balanceCardPressed]}
        >
          <View style={[styles.balanceIconWrap, { backgroundColor: c.surfaceMuted }]}>
            <Icon name="wallet-outline" size={18} color={c.warning} />
          </View>
          <View style={styles.balanceText}>
            <Text style={[styles.balanceLabel, { color: c.textMuted }]}>
              {t("settings.walletBalance", { defaultValue: "NetQwix Wallet" })}
            </Text>
            <Text style={[styles.balanceValue, { color: c.text }]}>
              ${Number(walletBalance).toFixed(2)}
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => openShellSurface(navigation, { surfaceId: "wallet", walletScreen: "PointsActivity" })}
          style={({ pressed }) => [styles.balanceCard, pressed && styles.balanceCardPressed]}
        >
          <View style={[styles.balanceIconWrap, { backgroundColor: c.surfaceMuted }]}>
            <Icon name="gift-outline" size={18} color={c.warning} />
          </View>
          <View style={styles.balanceText}>
            <Text style={[styles.balanceLabel, { color: c.textMuted }]}>
              {t("settings.pointsCollected", { defaultValue: "Points Collected" })}
            </Text>
            <Text style={[styles.balanceValue, { color: c.text }]}>
              {pointsBalance} {pointsBalance === 1 ? "Point" : "Points"}
            </Text>
          </View>
        </Pressable>
      </View>

      {variant === "account" ? (
        <AccountShortcuts
          navigation={navigation}
          accountType={accountType}
          onShareFeedback={() => setFeedbackOpen(true)}
        />
      ) : null}

      {isTrainer ? (
        <SettingsAccordion
        onLayout={trackSection("expert")} label={t("settings.expertTools", { defaultValue: "Expert settings" })}>
        {isTrainer && (
          <>
            <ListRow
              density="compact"
              icon="calendar-outline"
              title={t("settings.mySchedule")}
              onPress={() => openShell("trainerSchedule")}
            />
            <Divider />
            <ListRow
              density="compact"
              icon="pricetag-outline"
              title={t("settings.coachPromoCodes")}
              subtitle={t("settings.coachPromoCodesSubtitle")}
              onPress={() => openShell("trainerPromoCodes")}
            />
          </>
        )}
      </SettingsAccordion>
      ) : null}

      <SettingsAccordion
        onLayout={trackSection("security")}
        label={t("settings.security")}
        summary={t("settings.securityHint", {
          defaultValue: "Devices, app unlock, and wallet",
        })}
      >
        <ListRow
          density="compact"
          icon="phone-portrait-outline"
          title={t("settings.activeSessions")}
          subtitle={t("settings.activeSessionsSubtitle")}
          onPress={() => openHomeStackScreen(navigation, "ActiveSessions")}
        />
        <Divider />
        <ListRow
          density="compact"
          icon="phone-landscape-outline"
          title={t("settings.keepOtherDevices", {
            defaultValue: "Keep me signed in on other devices",
          })}
          subtitle={t("settings.keepOtherDevicesSubtitle", {
            defaultValue:
              "Off = signing in here ends sessions on your other phones and browsers",
          })}
          rightAdornment={
            <Switch
              value={keepOtherDevices}
              onValueChange={async (v) => {
                haptics.select();
                setKeepOtherDevices(v);
                await setKeepOtherDevicesSignedIn(v);
              }}
              trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
              thumbColor={keepOtherDevices ? c.brandAccent : c.neutral100}
              accessibilityLabel={t("settings.keepOtherDevices", {
                defaultValue: "Keep me signed in on other devices",
              })}
            />
          }
        />
        <Divider />
        <ListRow
          density="compact"
          icon="finger-print-outline"
          title={t("settings.appUnlockTitle", { label: unlockLabel })}
          subtitle={t("settings.appUnlockSubtitle")}
          rightAdornment={
            <Switch
              value={appUnlockOn}
              onValueChange={async (v) => {
                haptics.select();
                await setAppUnlockEnabled(v);
                setAppUnlockOn(v);
              }}
              trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
              thumbColor={appUnlockOn ? c.brandAccent : c.neutral100}
              accessibilityLabel={t("settings.appUnlockTitle", { label: unlockLabel })}
            />
          }
        />
        <Divider />
        <ListRow
          density="compact"
          icon="wallet-outline"
          title={t("settings.walletSecurity")}
          onPress={() => openShellSurface(navigation, { surfaceId: "wallet" })}
        />
      </SettingsAccordion>

      <SettingsAccordion
        onLayout={trackSection("privacy")} label={t("settings.privacy")} summary={t("settings.privacyHint", { defaultValue: "Who can see you and contact you." })}>
        <ListRow
          density="compact"
          icon="eye-off-outline"
          title={t("settings.privateAccount")}
          rightAdornment={
            privacyBusy ? (
              <ActivityIndicator size="small" color={c.brandAccent} />
            ) : (
              <Switch
                value={isPrivate}
                onValueChange={handlePrivacy}
                trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                thumbColor={isPrivate ? c.brandAccent : c.neutral100}
                accessibilityLabel={t("settings.privateAccount")}
              />
            )
          }
        />
        <Divider />
        <ListRow
          density="compact"
          icon="checkmark-done-outline"
          title={t("settings.readReceipts", { defaultValue: "Read receipts" })}
          subtitle={t("settings.readReceiptsHint", {
            defaultValue:
              "Show others a blue tick when you've read their messages.",
          })}
          rightAdornment={
            readReceiptsBusy ? (
              <ActivityIndicator size="small" color={c.brandAccent} />
            ) : (
              <Switch
                value={readReceipts}
                onValueChange={async (next) => {
                  setReadReceipts(next);
                  setReadReceiptsBusy(true);
                  try {
                    await setReadReceiptsEnabled(next);
                    patchUser({
                      privacy: {
                        ...((user as any)?.privacy ?? {}),
                        read_receipts_enabled: next,
                      },
                    } as any);
                  } catch (e) {
                    setReadReceipts(!next);
                    Alert.alert(
                      t("settings.readReceiptsErrorTitle", {
                        defaultValue: "Couldn't update read receipts",
                      }),
                      getApiErrorMessage(e)
                    );
                  } finally {
                    setReadReceiptsBusy(false);
                  }
                }}
                trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                thumbColor={readReceipts ? c.brandAccent : c.neutral100}
                accessibilityLabel={t("settings.readReceipts", { defaultValue: "Read receipts" })}
              />
            )
          }
        />
        <Divider />
        <ListRow
          density="compact"
          icon="time-outline"
          title={t("settings.showLastActive", { defaultValue: "Show last active" })}
          subtitle={t("settings.showLastActiveHint", {
            defaultValue: "Let people see when you were last online.",
          })}
          rightAdornment={
            visibilityBusy === "show_last_active" ? (
              <ActivityIndicator size="small" color={c.brandAccent} />
            ) : (
              <View style={styles.rightAdornmentRow}>
                <InlineSavedIndicator
                  visible={saved.is("visibility.show_last_active")}
                  tone={saved.tone("visibility.show_last_active")}
                />
                <Switch
                  value={visibility.show_last_active}
                  onValueChange={(v) => void handleVisibilityToggle("show_last_active", v)}
                  trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                  thumbColor={visibility.show_last_active ? c.brandAccent : c.neutral100}
                  accessibilityLabel={t("settings.showLastActive", { defaultValue: "Show last active" })}
                />
              </View>
            )
          }
        />
        <Divider />
        <ListRow
          density="compact"
          icon="radio-button-on-outline"
          title={t("settings.showOnlineStatus", { defaultValue: "Show online status" })}
          subtitle={t("settings.showOnlineStatusHint", {
            defaultValue: "Display the green presence dot to non-friends.",
          })}
          rightAdornment={
            visibilityBusy === "show_online_status" ? (
              <ActivityIndicator size="small" color={c.brandAccent} />
            ) : (
              <View style={styles.rightAdornmentRow}>
                <InlineSavedIndicator
                  visible={saved.is("visibility.show_online_status")}
                  tone={saved.tone("visibility.show_online_status")}
                />
                <Switch
                  value={visibility.show_online_status}
                  onValueChange={(v) => void handleVisibilityToggle("show_online_status", v)}
                  trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                  thumbColor={visibility.show_online_status ? c.brandAccent : c.neutral100}
                  accessibilityLabel={t("settings.showOnlineStatus", { defaultValue: "Show online status" })}
                />
              </View>
            )
          }
        />
        <Divider />
        <ListRow
          density="compact"
          icon="search-outline"
          title={t("settings.showInCommunitySearch", {
            defaultValue: "Show in community search",
          })}
          subtitle={t("settings.showInCommunitySearchHint", {
            defaultValue: "Let other members find your profile via search.",
          })}
          rightAdornment={
            visibilityBusy === "show_in_community_search" ? (
              <ActivityIndicator size="small" color={c.brandAccent} />
            ) : (
              <View style={styles.rightAdornmentRow}>
                <InlineSavedIndicator
                  visible={saved.is("visibility.show_in_community_search")}
                  tone={saved.tone("visibility.show_in_community_search")}
                />
                <Switch
                  value={visibility.show_in_community_search}
                  onValueChange={(v) =>
                    void handleVisibilityToggle("show_in_community_search", v)
                  }
                  trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                  thumbColor={visibility.show_in_community_search ? c.brandAccent : c.neutral100}
                  accessibilityLabel={t("settings.showInCommunitySearch", {
                    defaultValue: "Show in community search",
                  })}
                />
              </View>
            )
          }
        />
        <Divider />
        <ListRow
          density="compact"
          icon="chatbox-ellipses-outline"
          title={t("settings.allowMessageRequests", {
            defaultValue: "Allow message requests from non-friends",
          })}
          subtitle={t("settings.allowMessageRequestsHint", {
            defaultValue: "Off means only friends can DM you. Booked experts can always reach you.",
          })}
          rightAdornment={
            visibilityBusy === "allow_message_requests_from_non_friends" ? (
              <ActivityIndicator size="small" color={c.brandAccent} />
            ) : (
              <View style={styles.rightAdornmentRow}>
                <InlineSavedIndicator
                  visible={saved.is("visibility.allow_message_requests_from_non_friends")}
                  tone={saved.tone("visibility.allow_message_requests_from_non_friends")}
                />
                <Switch
                  value={visibility.allow_message_requests_from_non_friends}
                  onValueChange={(v) =>
                    void handleVisibilityToggle(
                      "allow_message_requests_from_non_friends",
                      v
                    )
                  }
                  trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                  thumbColor={
                    visibility.allow_message_requests_from_non_friends
                      ? c.brandAccent
                      : c.neutral100
                  }
                  accessibilityLabel={t("settings.allowMessageRequests", {
                    defaultValue: "Allow message requests from non-friends",
                  })}
                />
              </View>
            )
          }
        />
        <Divider />
        <ListRow
          density="compact"
          icon="ban-outline"
          title={t("settings.blockedAccounts", { defaultValue: "Blocked accounts" })}
          subtitle={t("settings.blockedAccountsSubtitle", {
            defaultValue: "Review or unblock people you've blocked.",
          })}
          onPress={() => openHomeStackScreen(navigation, "BlockedUsers")}
        />
        <Divider />
        <ListRow
          density="compact"
          icon="cloud-download-outline"
          title={t("settings.exportMyData", { defaultValue: "Export my data" })}
          subtitle={t("settings.exportMyDataSubtitle", {
            defaultValue: "Download an archive of everything we hold (GDPR / DPDP).",
          })}
          onPress={() => openHomeStackScreen(navigation, "DataExport")}
        />
        {isTrainer ? (
          <>
            <Divider />
            <ListRow
              density="compact"
              icon="shield-checkmark-outline"
              title={t("settings.twoFactor", { defaultValue: "Two-factor authentication" })}
              subtitle={t("settings.twoFactorSubtitle", {
                defaultValue: "Extra OTP step for expert accounts on new devices.",
              })}
              onPress={() => openHomeStackScreen(navigation, "TwoFactor")}
            />
          </>
        ) : null}
      </SettingsAccordion>

      <SettingsAccordion
        onLayout={trackSection("friendSharing")}
        label={t("friends.privacy.title", { defaultValue: "Friend content sharing" })}
        summary={t("friends.privacy.sectionHint", {
          defaultValue: "Control what friends can view or upload.",
        })}
        collapsible
        open={friendSharingOpen}
        onOpenChange={setFriendSharingOpen}
      >
        <ListRow
          density="compact"
          icon="videocam-outline"
          title={t("friends.privacy.allowViewMyClips", {
            defaultValue: "Allow friends to view my clips",
          })}
          subtitle={t("friends.privacy.allowViewMyClipsHint", {
            defaultValue: "Expert clips stay private unless a booked session unlocks them.",
          })}
          rightAdornment={
            friendContentBusy === "allow_friends_view_my_clips" ? (
              <ActivityIndicator size="small" color={c.brandAccent} />
            ) : (
              <Switch
                value={friendContent.allow_friends_view_my_clips}
                onValueChange={(v) => void handleFriendContentToggle("allow_friends_view_my_clips", v)}
                trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                thumbColor={friendContent.allow_friends_view_my_clips ? c.brandAccent : c.neutral100}
              />
            )
          }
        />
        <Divider />
        <ListRow
          density="compact"
          icon="cloud-upload-outline"
          title={t("friends.privacy.allowUploadToMe", {
            defaultValue: "Allow friends to upload Videos to my account",
          })}
          subtitle={t("friends.privacy.allowUploadToMeHint", {
            defaultValue: "Uploads land in your locker and count against your storage quota.",
          })}
          rightAdornment={
            friendContentBusy === "allow_friends_upload_to_me" ? (
              <ActivityIndicator size="small" color={c.brandAccent} />
            ) : (
              <Switch
                value={friendContent.allow_friends_upload_to_me}
                onValueChange={(v) => void handleFriendContentToggle("allow_friends_upload_to_me", v)}
                trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                thumbColor={friendContent.allow_friends_upload_to_me ? c.brandAccent : c.neutral100}
              />
            )
          }
        />
        {friendOverrideRows.map((friendRow, index) => {
          const fid = String(friendRow?._id ?? "");
          if (!fid) return null;
          const override = friendContent.per_friend_overrides?.find((row) => row.friend_id === fid);
          return (
            <React.Fragment key={fid}>
              <Divider />
              <View style={styles.friendOverrideRow}>
                <View style={styles.friendOverrideHeader}>
                  <Text style={styles.friendOverrideName}>
                    {friendRow.fullname ?? friendRow.fullName ?? t("friends.friendDefault")}
                  </Text>
                  <Text style={styles.friendOverrideHint}>
                    {index === 0
                      ? t("friends.privacy.perFriendOverrides", {
                          defaultValue: "Per-friend overrides",
                        })
                      : ""}
                  </Text>
                </View>
                <View style={styles.friendOverrideControls}>
                  <Text style={styles.friendOverrideLabel}>{t("friends.privacy.view", { defaultValue: "View" })}</Text>
                  <Switch
                    value={override?.allow_view_clips !== false}
                    disabled={friendContentBusy === `friendContent.${fid}.allow_view_clips`}
                    onValueChange={(v) => void handlePerFriendContentToggle(fid, "allow_view_clips", v)}
                    trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                    thumbColor={override?.allow_view_clips !== false ? c.brandAccent : c.neutral100}
                  />
                  <Text style={styles.friendOverrideLabel}>{t("friends.privacy.upload", { defaultValue: "Upload" })}</Text>
                  <Switch
                    value={override?.allow_upload !== false}
                    disabled={friendContentBusy === `friendContent.${fid}.allow_upload`}
                    onValueChange={(v) => void handlePerFriendContentToggle(fid, "allow_upload", v)}
                    trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                    thumbColor={override?.allow_upload !== false ? c.brandAccent : c.neutral100}
                  />
                </View>
              </View>
            </React.Fragment>
          );
        })}
      </SettingsAccordion>

      <SettingsAccordion
        onLayout={trackSection("notifications")}
        label={t("settings.notificationsHeader", { defaultValue: "Notifications" })}
      >
        <ListRow
          density="compact"
          icon="notifications-circle-outline"
          title={t("settings.notificationPreferencesTitle", {
            defaultValue: "Notification preferences",
          })}
          subtitle={t("settings.notificationPreferencesHint", {
            defaultValue: "Categories, channels, mute, quiet hours, session reminders",
          })}
          onPress={() => openHomeStackScreen(navigation, "NotificationPreferences")}
        />
        {(
          [
            ["promotional", "email", t("settings.promotionalEmail")],
            ["promotional", "sms", t("settings.promotionalSms")],
            ["transactional", "email", t("settings.transactionalEmail")],
            ["transactional", "sms", t("settings.transactionalSms")],
          ] as const
        ).map(([cat, ch, label]) => {
          const busy = notifBusy === `${cat}.${ch}`;
          const on = notif[cat][ch];
          return (
            <React.Fragment key={`${cat}-${ch}`}>
              <Divider />
              <ListRow
                density="compact"
                icon="notifications-outline"
                title={label}
                rightAdornment={
                  busy ? (
                    <ActivityIndicator size="small" color={c.brandAccent} />
                  ) : (
                    <Switch
                      value={on}
                      onValueChange={(v) => void handleNotifToggle(cat, ch, v)}
                      trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                      thumbColor={on ? c.brandAccent : c.neutral100}
                    />
                  )
                }
              />
            </React.Fragment>
          );
        })}
      </SettingsAccordion>

      <SettingsAccordion
        onLayout={trackSection("appearance")}
        label={t("settings.appearance")}
        summary={
          themeMode === "system"
            ? t("settings.themeMatchSystem")
            : themeMode === "light"
              ? t("settings.themeLight")
              : t("settings.themeDark")
        }
      >
        <View style={{ padding: space.md }}>
          <SegmentedControl<ThemeMode>
            options={[
              { key: "system", label: t("settings.themeSystemShort", { defaultValue: "System" }) },
              { key: "light", label: t("settings.themeLightShort", { defaultValue: "Light" }) },
              { key: "dark", label: t("settings.themeDarkShort", { defaultValue: "Dark" }) },
            ]}
            value={themeMode}
            onChange={(mode) => {
              haptics.select();
              setThemeMode(mode);
            }}
          />
        </View>
        <Divider />
        <ListRow
          density="compact"
          icon="phone-portrait-outline"
          title={t("settings.hapticFeedback")}
          subtitle={t("settings.hapticFeedbackSubtitle")}
          haptic="none"
          rightAdornment={
            <Switch
              value={hapticsOn}
              onValueChange={(v) => {
                setHapticsOn(v);
                setHapticsEnabled(v);
                if (v) haptics.tap();
              }}
              trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
              thumbColor={hapticsOn ? c.brandAccent : c.neutral100}
              accessibilityLabel={t("settings.hapticFeedback")}
            />
          }
        />
      </SettingsAccordion>

      <SettingsAccordion
        onLayout={trackSection("storage")}
        label={t("settings.storage")}
        summary={storagePlanLabel}
      >
        <ListRow
          density="compact"
          icon="cloud-outline"
          title={t("settings.storagePlan")}
          subtitle={t("settings.storagePlanSubtitle")}
          onPress={() => openHomeStackScreen(navigation, "StoragePlan")}
        />
      </SettingsAccordion>

      <SettingsAccordion
        onLayout={trackSection("regional")} label={t("settings.regionalTitle")} summary={tzDraft}>
        <ListRow
          density="compact"
          icon="globe-outline"
          title={t("settings.timezone")}
          subtitle={tzDraft}
          onPress={() => setTzOpen(true)}
          rightAdornment={regionalBusy ? <ActivityIndicator size="small" color={c.brandAccent} /> : undefined}
        />
      </SettingsAccordion>

      <TimeZoneSearchModal
        visible={tzOpen}
        selectedId={tzDraft}
        onClose={() => setTzOpen(false)}
        onConfirm={(iana) => void saveRegional(iana)}
      />

      <SettingsAccordion
        onLayout={trackSection("support")} label={t("settings.legalMore", { defaultValue: "Legal & more" })}>
        {supportRows.map((row, idx) => (
          <React.Fragment key={row.label}>
            {idx > 0 ? <Divider /> : null}
            <ListRow density="compact" icon={row.icon} title={row.label} onPress={row.onPress} />
          </React.Fragment>
        ))}
      </SettingsAccordion>

      <SettingsAccordion label={t("settings.sessionSection", { defaultValue: "Session" })}>
        <ListRow
          density="compact"
          icon="log-out-outline"
          title={t("settings.signOut")}
          destructive
          onPress={handleSignOut}
          hideChevron
        />
        <Divider />
        <ListRow
          density="compact"
          icon="globe-outline"
          title={t("auth.signOutAll")}
          subtitle={t("settings.signOutAllSubtitle")}
          destructive
          onPress={handleSignOutAll}
          hideChevron
        />
      </SettingsAccordion>

      <SettingsAccordion
        onLayout={trackSection("danger")} label={t("settings.dangerZone")}>
        <ListRow
          density="compact"
          icon="moon-outline"
          title={t("settings.hibernateAccount", { defaultValue: "Pause my account" })}
          subtitle={t("settings.hibernateSubtitle", {
            defaultValue:
              "Hide your profile, pause messages and bookings. Come back anytime with a one-time code.",
          })}
          onPress={handleHibernateAccount}
        />
        <Divider />
        <ListRow
          density="compact"
          icon="trash-outline"
          title={t("settings.deleteAccount")}
          subtitle={t("settings.deleteAccountSubtitle")}
          destructive
          onPress={handleDeleteAccount}
        />
      </SettingsAccordion>

      <Text
        style={{
          ...typography.caption,
          textAlign: "center",
          color: c.textMuted,
          paddingTop: space.sm,
        }}
      >
        {t("settings.footerVersion")}
      </Text>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          paddingBottom: space.md,
          paddingTop: 4,
        }}
        accessibilityRole="text"
        accessibilityLabel={t("settings.footerCreditA11y", {
          defaultValue: "Made with love by {{label}}",
          label: DEVDUDES_LABEL,
        })}
      >
        <Text style={[typography.caption, { color: c.textMuted }]}>
          {t("settings.footerCreditPrefix", { defaultValue: "Made with " })}
        </Text>
        <Text style={typography.caption}>{"\u2764\uFE0F"}</Text>
        <Text style={[typography.caption, { color: c.textMuted }]}>
          {t("settings.footerCreditBy", { defaultValue: " by " })}
        </Text>
        <Pressable
          onPress={() => {
            void Linking.openURL(DEVDUDES_URL).catch(() => {
              /* best-effort external link */
            });
          }}
          hitSlop={6}
          accessibilityRole="link"
          accessibilityLabel={DEVDUDES_LABEL}
        >
          <Text
            style={{
              ...typography.captionStrong,
              color: c.brandNavy,
              textDecorationLine: "underline",
            }}
          >
            {DEVDUDES_LABEL}
          </Text>
        </Pressable>
      </View>
        </>
      )}



      <FeedbackSheet visible={feedbackOpen} onClose={closeFeedback} isSignedIn />
    </ScreenContainer>
  );
}

function Divider() {
  const c = useThemeColors();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: c.border,
        marginLeft: space.md + 28 + space.sm,
      }}
    />
  );
}
