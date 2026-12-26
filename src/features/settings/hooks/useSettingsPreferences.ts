import { useEffect, useState } from "react";
import { whileSigningOut } from "../../../lib/auth/authSessionGuard";
import { Alert } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AccountType } from "../../../constants/accountType";
import { areHapticsEnabled, setHapticsEnabled } from "../../../lib/haptics";
import {
  readZizzyHiddenFromStorage,
  writeZizzyHiddenToStorage,
} from "../../ai/zizzyPreference";
import { useZizzyStore } from "../../ai/zizzyStore";
import { useInlineSaved } from "../../../lib/forms/useInlineSaved";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { notify } from "../../../lib/ui/notify";
import { revokeAllAuthSessions } from "../../auth/api/authSessionsApi";
import { unregisterDevicePushToken } from "../../notifications/pushTokens";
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
import { setReadReceiptsEnabled } from "../../chats/api/chatActionsApi";
import {
  fetchFriends,
  patchUserNotificationSettings,
  postAccountPrivacy,
  putProfile,
  readNotificationPrefs,
  type UserNotificationPrefs,
} from "../../home/api/homeApi";
import {
  readFriendContentSettings,
  readProfileVisibility,
  updateFriendContentSettings,
  updatePerFriendContentSettings,
  updateProfileVisibility,
  type FriendContentSettings,
  type ProfileVisibility,
} from "../api/privacyApi";

const DEFAULT_TZ = "America/New_York";

/**
 * State and save handlers behind the Settings screen: privacy, visibility,
 * friend sharing, notification channels, app unlock, haptics, timezone and
 * sign-out. Every toggle updates optimistically, rolls back on failure, and
 * reports through `saved` for the inline "Saved" tick.
 */
export function useSettingsPreferences() {
  const { t } = useAppTranslation();
  const { user, accountType, signOut, patchUser } = useAuth();

  /** Transient "Saved ✓" pills next to each toggle instead of a toast per flip. */
  const saved = useInlineSaved();

  const [tzDraft, setTzDraft] = useState(DEFAULT_TZ);
  const [regionalBusy, setRegionalBusy] = useState(false);
  const [isPrivate, setIsPrivate] = useState(Boolean(user?.isPrivate));
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [notif, setNotif] = useState<UserNotificationPrefs>(() => readNotificationPrefs(user));
  const [notifBusy, setNotifBusy] = useState<string | null>(null);
  const [readReceipts, setReadReceipts] = useState(
    (user as any)?.privacy?.read_receipts_enabled !== false
  );
  const [readReceiptsBusy, setReadReceiptsBusy] = useState(false);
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
  const [hapticsOn, setHapticsOn] = useState(areHapticsEnabled());
  const [zizzyOn, setZizzyOn] = useState(() => !readZizzyHiddenFromStorage());

  useEffect(() => {
    if (!user) return;
    setTzDraft(
      typeof user.time_zone === "string" && user.time_zone.trim()
        ? (user.time_zone as string).trim()
        : DEFAULT_TZ
    );
  }, [user]);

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

  /** Timezone applies immediately; revert the draft if the save fails. */
  const saveRegional = async (nextRaw: string) => {
    if (!accountType) {
      Alert.alert(t("settings.regionalError"), t("settings.notSignedIn"));
      return;
    }
    const role = accountType === AccountType.TRAINER ? "Trainer" : "Trainee";
    const previous = tzDraft;
    const nextTz = nextRaw.trim() || DEFAULT_TZ;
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

  const handleReadReceiptsToggle = async (next: boolean) => {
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

  const handleKeepOtherDevicesToggle = async (v: boolean) => {
    setKeepOtherDevices(v);
    await setKeepOtherDevicesSignedIn(v);
  };

  const handleAppUnlockToggle = async (v: boolean) => {
    await setAppUnlockEnabled(v);
    setAppUnlockOn(v);
  };

  const handleHapticsToggle = (v: boolean) => {
    setHapticsOn(v);
    setHapticsEnabled(v);
  };

  const handleZizzyToggle = (v: boolean) => {
    setZizzyOn(v);
    writeZizzyHiddenToStorage(!v);
    useZizzyStore.getState().setHidden(!v);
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
        onPress: () =>
          whileSigningOut(async () => {
            try {
              // Before the sessions end, while this device can still be identified to the server.
              await unregisterDevicePushToken();
              await revokeAllAuthSessions();
            } catch (e) {
              Alert.alert(t("auth.signOutAll"), getApiErrorMessage(e, t("auth.signOutAll")));
            } finally {
              await signOut();
            }
          }),
      },
    ]);
  };

  return {
    saved,
    tzDraft,
    regionalBusy,
    saveRegional,
    isPrivate,
    privacyBusy,
    handlePrivacy,
    notif,
    notifBusy,
    handleNotifToggle,
    readReceipts,
    readReceiptsBusy,
    handleReadReceiptsToggle,
    appUnlockOn,
    unlockLabel,
    handleAppUnlockToggle,
    keepOtherDevices,
    handleKeepOtherDevicesToggle,
    visibility,
    visibilityBusy,
    handleVisibilityToggle,
    friendContent,
    friendContentBusy,
    friendsForOverrides,
    handleFriendContentToggle,
    handlePerFriendContentToggle,
    hapticsOn,
    handleHapticsToggle,
    zizzyOn,
    handleZizzyToggle,
    handleSignOut,
    handleSignOutAll,
  };
}

export type SettingsPreferences = ReturnType<typeof useSettingsPreferences>;
