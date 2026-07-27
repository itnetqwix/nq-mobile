import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  Linking,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Banner,
  Card,
  Header,
  ListRow,
  ScreenLoadingState,
  SectionHeader,
  SettingsSectionSkeleton,
} from "../../../components/ui";
import { space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { haptics } from "../../../lib/haptics";
import { queryKeys } from "../../../lib/queryKeys";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  fetchNotificationPreferences,
  NOTIFICATION_CATEGORIES,
  type NotificationCategoryId,
  setMuteUntil,
  updateNotificationPreferences,
} from "../api/notificationsPrefsApi";
import {
  ensureNotificationPermissions,
  getPushRegistryHealth,
  registerDevicePushToken,
  requestPushPermissionForReason,
  type PushRegistryHealth,
} from "../pushTokens";
import { QuietHoursSheet } from "../components/QuietHoursSheet";
import { MuteForSheet } from "../components/MuteForSheet";

function pushHealthCopy(health: PushRegistryHealth): string | null {
  switch (health.status) {
    case "ok":
      return health.kind
        ? `Push token registered (${health.kind})`
        : "Push token registered";
    case "no_permission":
      return null;
    case "no_device":
      return "Push unavailable on simulator";
    case "register_failed":
      return "Push token not registered with NetQwix — try toggling a push category";
    default:
      return null;
  }
}
const CATEGORY_ICONS: Record<
  NotificationCategoryId,
  keyof typeof Ionicons.glyphMap
> = {
  messages: "chatbubble-ellipses-outline",
  bookings: "calendar-outline",
  payments: "card-outline",
  marketing: "megaphone-outline",
};

const CHANNEL_IDS = ["push", "email", "sms"] as const;

const REMINDER_CADENCES = ["standard", "minimal", "aggressive", "off"] as const;
type ReminderCadence = (typeof REMINDER_CADENCES)[number];

function formatTimeRange(startMin: number, endMin: number): string {
  const fmt = (m: number) => {
    const h = Math.floor(m / 60);
    const mm = m % 60;
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = ((h + 11) % 12) + 1;
    return `${h12}:${String(mm).padStart(2, "0")} ${ampm}`;
  };
  return `${fmt(startMin)} – ${fmt(endMin)}`;
}

function formatMuteUntil(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (d.getTime() <= Date.now()) return null;
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? `Muted until ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
    : `Muted until ${d.toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}`;
}

export function NotificationPreferencesScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useNotificationPreferencesStyles();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();

  const { data: prefs, isLoading } = useQuery({
    queryKey: queryKeys.notifications.preferences,
    queryFn: fetchNotificationPreferences,
  });

  const [cadenceBusy, setCadenceBusy] = useState(false);

  const [pushPermStatus, setPushPermStatus] = useState<"granted" | "denied" | "undetermined">(
    "undetermined"
  );
  const [pushHealth, setPushHealth] = useState<PushRegistryHealth>(() =>
    getPushRegistryHealth()
  );
  const [muteSheetOpen, setMuteSheetOpen] = useState(false);
  const [quietSheetOpen, setQuietSheetOpen] = useState(false);

  useEffect(() => {
    void (async () => {
      const s = await ensureNotificationPermissions();
      setPushPermStatus(s);
      if (s === "granted") {
        await registerDevicePushToken();
      }
      setPushHealth(getPushRegistryHealth());
    })();
  }, []);

  const mutedLabel = useMemo(
    () => formatMuteUntil(prefs?.mute_until ?? null),
    [prefs?.mute_until]
  );

  const handleToggle = async (
    category: NotificationCategoryId,
    channel: "push" | "email" | "sms",
    next: boolean
  ) => {
    haptics.select();
    // Just-in-time push prompt: turning a push channel on requires
    // an OS permission grant if we don't have one yet.
    if (channel === "push" && next && pushPermStatus !== "granted") {
      const ok = await requestPushPermissionForReason(
        category === "messages"
          ? "chat_message"
          : category === "bookings"
          ? "booking_reminder"
          : category === "payments"
          ? "session_starting"
          : "marketing"
      );
      if (!ok) {
        // OS denied; flip nothing.
        setPushPermStatus("denied");
        return;
      }
      setPushPermStatus("granted");
      setPushHealth(getPushRegistryHealth());
    }
    const previous = prefs?.channels[category];
    queryClient.setQueryData(
      queryKeys.notifications.preferences,
      (old: any) => {
        if (!old) return old;
        return {
          ...old,
          channels: {
            ...old.channels,
            [category]: {
              ...old.channels[category],
              [channel]: next,
            },
          },
        };
      }
    );
    try {
      await updateNotificationPreferences({
        channels: {
          [category]: { ...previous, [channel]: next },
        } as any,
      });
    } catch {
      haptics.error();
      queryClient.setQueryData(
        queryKeys.notifications.preferences,
        (old: any) => {
          if (!old) return old;
          return {
            ...old,
            channels: {
              ...old.channels,
              [category]: { ...old.channels[category], [channel]: !next },
            },
          };
        }
      );
    }
  };

  const handleCadenceChange = async (cadence: ReminderCadence) => {
    if (!prefs || prefs.bookingReminderCadence === cadence) return;
    haptics.select();
    if (cadence !== "off" && pushPermStatus !== "granted") {
      const ok = await requestPushPermissionForReason("booking_reminder");
      if (!ok) {
        setPushPermStatus("denied");
        return;
      }
      setPushPermStatus("granted");
    }
    setCadenceBusy(true);
    const previous = prefs.bookingReminderCadence ?? "standard";
    queryClient.setQueryData(queryKeys.notifications.preferences, (old: any) =>
      old ? { ...old, bookingReminderCadence: cadence } : old
    );
    try {
      await updateNotificationPreferences({ bookingReminderCadence: cadence });
    } catch {
      haptics.error();
      queryClient.setQueryData(queryKeys.notifications.preferences, (old: any) =>
        old ? { ...old, bookingReminderCadence: previous } : old
      );
    } finally {
      setCadenceBusy(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <Header
        title={t("notifications.preferences.title")}
        onBack={() => navigation.goBack()}
      />

      {isLoading || !prefs ? (
        <ScreenLoadingState
          variant="skeleton"
          style={{ padding: space.md }}
          skeleton={
            <>
              <SettingsSectionSkeleton rows={2} />
              <SettingsSectionSkeleton rows={4} />
            </>
          }
        />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: space.md, paddingBottom: insets.bottom + space.xl }}
          showsVerticalScrollIndicator={false}
        >
          {pushPermStatus === "denied" ? (
            <Banner
              tone="warning"
              title={t("notifications.preferences.pushDenied.title")}
              description={t("notifications.preferences.pushDenied.description")}
              action={{
                label: t("notifications.preferences.pushDenied.openSettings", {
                  defaultValue: "Open Settings",
                }),
                onPress: () => void Linking.openSettings(),
              }}
            />
          ) : null}
          {pushPermStatus === "granted" && pushHealthCopy(pushHealth) ? (
            <Banner
              tone={pushHealth.status === "ok" ? "success" : "warning"}
              title="Device push"
              description={pushHealthCopy(pushHealth) ?? undefined}
            />
          ) : null}

          <SectionHeader label="Quick actions" />
          <Card variant="outlined" padding={0} style={styles.sectionCard}>
            <ListRow
              icon="moon-outline"
              title={mutedLabel ?? "Mute notifications"}
              subtitle="Pause pushes for 1 hour, 8 hours, until tomorrow morning…"
              onPress={() => setMuteSheetOpen(true)}
              rightAdornment={
                mutedLabel ? (
                  <Pressable
                    hitSlop={8}
                    onPress={async () => {
                      haptics.tap();
                      await setMuteUntil(null);
                      void queryClient.invalidateQueries({
                        queryKey: queryKeys.notifications.preferences,
                      });
                    }}
                  >
                    <Text style={styles.unmuteLabel}>Unmute</Text>
                  </Pressable>
                ) : (
                  <Ionicons name="chevron-forward" size={20} color={c.textMuted} />
                )
              }
            />
            <View style={styles.divider} />
            <ListRow
              icon="time-outline"
              title="Quiet hours"
              subtitle={
                prefs.quiet_hours.enabled
                  ? `${formatTimeRange(prefs.quiet_hours.start_minutes, prefs.quiet_hours.end_minutes)} · ${prefs.quiet_hours.timezone}`
                  : "Off"
              }
              onPress={() => setQuietSheetOpen(true)}
              rightAdornment={<Ionicons name="chevron-forward" size={20} color={c.textMuted} />}
            />
          </Card>

          <SectionHeader label="What to notify me about" />
          <Card variant="outlined" padding={0} style={styles.sectionCard}>
            <View style={styles.matrixHeaderRow}>
              <View style={{ flex: 1 }} />
              {CHANNEL_IDS.map((ch) => (
                <Text key={ch} style={styles.matrixHeaderLabel}>
                  {t(`notifications.preferences.channels.${ch}`)}
                </Text>
              ))}
            </View>
            {NOTIFICATION_CATEGORIES.map((cat, idx) => {
              const row = prefs.channels[cat];
              return (
                <View
                  key={cat}
                  style={[
                    styles.matrixRow,
                    idx !== NOTIFICATION_CATEGORIES.length - 1 && styles.matrixRowBorder,
                  ]}
                >
                  <View style={styles.matrixRowLeft}>
                    <View style={[styles.iconBubble, { backgroundColor: c.brandAccentSubtle }]}>
                      <Ionicons name={CATEGORY_ICONS[cat]} size={18} color={c.brandAccent} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.titleSm, { color: c.text }]}>
                        {t(`notifications.preferences.categories.${cat}.title`)}
                      </Text>
                      <Text style={[typography.bodySm, { color: c.textMuted }]}>
                        {t(`notifications.preferences.categories.${cat}.subtitle`)}
                      </Text>
                    </View>
                  </View>
                  {CHANNEL_IDS.map((ch) => (
                    <View key={ch} style={styles.matrixCell}>
                      <Switch
                        value={!!row[ch]}
                        onValueChange={(v) => void handleToggle(cat, ch, v)}
                        trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                        thumbColor={row[ch] ? c.brandAccent : c.neutral100}
                      />
                    </View>
                  ))}
                </View>
              );
            })}
          </Card>

          <SectionHeader label={t("settings.bookingReminders", { defaultValue: "Session reminders" })} />
          <Card variant="outlined" padding={0} style={styles.sectionCard}>
            {REMINDER_CADENCES.map((cadence, idx) => {
              const selected = (prefs.bookingReminderCadence ?? "standard") === cadence;
              return (
                <View key={cadence}>
                  {idx > 0 ? <View style={styles.divider} /> : null}
                  <ListRow
                    icon={
                      cadence === "off"
                        ? "notifications-off-outline"
                        : cadence === "aggressive"
                        ? "alarm-outline"
                        : "notifications-outline"
                    }
                    title={t(`settings.reminderCadence.${cadence}.title`)}
                    subtitle={t(`settings.reminderCadence.${cadence}.subtitle`)}
                    rightAdornment={
                      cadenceBusy && selected ? (
                        <ActivityIndicator size="small" color={c.brandAccent} />
                      ) : selected ? (
                        <Ionicons name="checkmark-circle" size={22} color={c.brandAccent} />
                      ) : (
                        <Ionicons name="ellipse-outline" size={22} color={c.neutral300} />
                      )
                    }
                    onPress={() => void handleCadenceChange(cadence)}
                    hideChevron
                  />
                </View>
              );
            })}
          </Card>
        </ScrollView>
      )}

      <MuteForSheet
        visible={muteSheetOpen}
        onClose={() => setMuteSheetOpen(false)}
        onApplied={() => {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.notifications.preferences,
          });
        }}
      />
      <QuietHoursSheet
        visible={quietSheetOpen}
        initial={prefs?.quiet_hours ?? { enabled: false, start_minutes: 22 * 60, end_minutes: 7 * 60, timezone: "UTC" }}
        onClose={() => setQuietSheetOpen(false)}
        onApplied={() => {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.notifications.preferences,
          });
        }}
      />
    </View>
  );
}

function useNotificationPreferencesStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1 },
      sectionCard: { marginBottom: space.md, overflow: "hidden" },
      unmuteLabel: {
        color: palette.danger,
        fontWeight: "700",
        fontSize: 13,
      },
      divider: { height: StyleSheet.hairlineWidth, backgroundColor: palette.border },
      matrixHeaderRow: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 6,
      },
      matrixHeaderLabel: {
        width: 64,
        textAlign: "center",
        fontSize: 11,
        fontWeight: "700",
        color: palette.textMuted,
        textTransform: "uppercase",
        letterSpacing: 0.4,
      },
      matrixRow: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 16,
        paddingVertical: 12,
      },
      matrixRowBorder: {
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      matrixRowLeft: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingRight: 8,
      },
      iconBubble: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
      },
      matrixCell: { width: 64, alignItems: "center" },
    })
  );
}
