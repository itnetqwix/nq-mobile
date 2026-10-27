import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { FlashList } from "@shopify/flash-list";
import React, { useCallback, useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  ZoomOut,
} from "react-native-reanimated";
import {
  AppText,
  EmptyState,
  Icon,
  MorphRefreshScrollSurface,
  NotificationRowSkeleton,
  PressableScale,
  SkeletonGroup,
} from "../../../components/ui";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { notificationVisual } from "../lib/notificationVisuals";
import {
  FLASHLIST_PERF_DEFAULTS,
} from "../../../lib/lists/flatListPerf";
import type { RootStackParamList } from "../../../navigation/types";
import {
  buildNotificationRoute,
  navigateNotificationRoute,
} from "../../../lib/notifications/notificationRouting";
import { durations, radii, space, useThemeColors, useThemedStyles } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
import { useFloatingTabBarBottomInset } from "../../../navigation/useFloatingTabBarBottomInset";
import { flatListKeyExtractor } from "../../../lib/lists/trainerListUtils";
import { fetchNotifications } from "../../home/api/homeApi";
import { useNotifications } from "../NotificationContext";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { localizeNotificationItem } from "../../../lib/intl/notificationCopy";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { haptics } from "../../../lib/haptics";

function timeAgo(
  dateStr: string | undefined,
  t: (key: string, opts?: Record<string, unknown>) => string
): string {
  if (!dateStr) return "";
  try {
    const diff = Date.now() - new Date(dateStr).getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return t("notifications.justNow");
    if (minutes < 60) return t("notifications.minutesAgo", { count: minutes });
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return t("notifications.hoursAgo", { count: hours });
    const days = Math.floor(hours / 24);
    return t("notifications.daysAgo", { count: days });
  } catch {
    return "";
  }
}

type ListEntry =
  | { kind: "header"; key: string; label: string }
  | { kind: "item"; key: string; item: any; index: number };

function dayBucket(dateStr: string | undefined): "today" | "yesterday" | "earlier" {
  if (!dateStr) return "earlier";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "earlier";
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const dayMs = 24 * 60 * 60 * 1000;
  if (d.getTime() >= startOfToday.getTime()) return "today";
  if (d.getTime() >= startOfToday.getTime() - dayMs) return "yesterday";
  return "earlier";
}

function NotificationItem({
  item,
  onPress,
  index = 0,
}: {
  item: any;
  onPress: () => void;
  index?: number;
}) {
  const { t, i18n } = useAppTranslation();
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();
  const styles = useNotificationItemStyles();
  const localized = useMemo(
    () => localizeNotificationItem(item as Record<string, unknown>),
    [item, i18n.language]
  );
  const visual = notificationVisual(localized.title as string | undefined, c);
  const isRead = Boolean(localized?.isRead ?? localized?.is_read ?? false);
  const bodyText = localized?.body ?? localized?.description ?? "";

  /** 1 while unread, eases to 0 when the item is marked read (tint fades out). */
  const unread = useSharedValue(isRead ? 0 : 1);
  useEffect(() => {
    unread.value = withTiming(isRead ? 0 : 1, { duration: reduceMotion ? 0 : durations.slow * 2 });
  }, [isRead, reduceMotion, unread]);
  const tintStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(unread.value, [0, 1], [c.surfaceElevated, c.brandAccentSubtle]),
  }));

  return (
    <FadeInView index={index} direction="down">
      <PressableScale
        haptic="none"
        pressedScale={0.99}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t("notifications.openA11y", {
          title: (localized?.title as string) ?? t("notifications.notificationDefault"),
        })}
      >
        <Animated.View style={[styles.item, tintStyle]}>
          <View style={[styles.iconWrap, { backgroundColor: visual.bg }]}>
            <Icon name={visual.icon} size={22} color={visual.fg} />
          </View>
          <View style={styles.itemContent}>
            {!!localized?.title && (
              <AppText
                variant={isRead ? "bodyMd" : "bodyMdStrong"}
                style={{ color: isRead ? c.textSecondary : c.textHeading }}
                numberOfLines={2}
              >
                {localized.title as string}
              </AppText>
            )}
            {!!bodyText && (
              <AppText variant="bodySm" tone="muted" style={styles.itemBody} numberOfLines={3}>
                {bodyText as string}
              </AppText>
            )}
          </View>
          <View style={styles.meta}>
            {!!localized?.createdAt && (
              <AppText variant="micro" tone="muted">
                {timeAgo(localized.createdAt as string, t)}
              </AppText>
            )}
            {!isRead && (
              <Animated.View
                exiting={reduceMotion ? undefined : ZoomOut.duration(durations.base)}
                style={[styles.unreadDot, { backgroundColor: c.brandAccent }]}
              />
            )}
          </View>
        </Animated.View>
      </PressableScale>
    </FadeInView>
  );
}

type ShellNav = NativeStackNavigationProp<RootStackParamList>;

export function NotificationsScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useNotificationListStyles();
  const bottomPad = useFloatingTabBarBottomInset(space.md);
  const navigation = useNavigation<ShellNav>();
  const { markFirstPageRead, refreshInbox } = useNotifications();

  const { data: notifications = [], isLoading, isError, isRefetching, refetch } = useQuery({
    queryKey: queryKeys.notifications.inbox,
    queryFn: () => fetchNotifications(1, 50),
    staleTime: 30_000,
  });

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        try {
          await markFirstPageRead();
          if (!cancelled) await refreshInbox();
        } catch {
          /* non-blocking */
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [markFirstPageRead, refreshInbox])
  );

  const handleNotificationPress = useCallback(
    (item: any) => {
      const route = buildNotificationRoute({
        title: item?.title,
        bookingInfo: item?.bookingInfo ?? item?.booking_info,
        data: (item?.data ?? item?.payload ?? {}) as Record<string, unknown>,
      });
      if (!route) return;
      haptics.tap();
      try {
        if (route.kind === "shell") {
          (navigation as any).push("ShellSurface", { surfaceId: route.surfaceId });
          return;
        }
        if (route.kind === "feature") {
          (navigation as any).push("DashboardFeature", {
            featureId: route.featureId,
          });
          return;
        }
        navigateNotificationRoute(route);
      } catch {
        /* swallow — non-blocking */
      }
    },
    [navigation]
  );

  const entries = useMemo<ListEntry[]>(() => {
    const labels = {
      today: t("notifications.today", { defaultValue: "Today" }),
      yesterday: t("notifications.yesterday", { defaultValue: "Yesterday" }),
      earlier: t("notifications.earlier", { defaultValue: "Earlier" }),
    };
    const out: ListEntry[] = [];
    let last: string | null = null;
    notifications.forEach((item: any, index: number) => {
      const bucket = dayBucket(item?.createdAt);
      if (bucket !== last) {
        out.push({ kind: "header", key: `header-${bucket}`, label: labels[bucket] });
        last = bucket;
      }
      out.push({ kind: "item", key: flatListKeyExtractor(item, index), item, index });
    });
    return out;
  }, [notifications, t]);

  if (isLoading) {
    return (
      <View style={{ flex: 1 }}>
        <SkeletonGroup count={6} renderRow={() => <NotificationRowSkeleton />} />
      </View>
    );
  }

  if (isError && notifications.length === 0) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: space.lg }}>
        <EmptyState
          icon="cloud-offline-outline"
          title={t("notifications.loadFailed", { defaultValue: "Couldn't load notifications" })}
          description={t("notifications.loadFailedBody", {
            defaultValue: "Check your connection and try again.",
          })}
          actionLabel={t("common.retry", { defaultValue: "Try again" })}
          onAction={() => void refetch()}
        />
      </View>
    );
  }

  return (
    <MorphRefreshScrollSurface onRefresh={refetch} externalRefreshing={isRefetching} tintColor={c.iconPrimary}>
      {({ refreshControl, onScroll, scrollEventThrottle }) => (
        <FlashList
          data={entries}
          keyExtractor={(entry) => entry.key}
          getItemType={(entry) => entry.kind}
          renderItem={({ item: entry }) =>
            entry.kind === "header" ? (
              <View style={styles.sectionHeader}>
                <AppText variant="overline" tone="muted">
                  {entry.label.toUpperCase()}
                </AppText>
              </View>
            ) : (
              <NotificationItem
                item={entry.item}
                index={entry.index}
                onPress={() => handleNotificationPress(entry.item)}
              />
            )
          }
          contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
          refreshControl={refreshControl}
          onScroll={onScroll}
          scrollEventThrottle={scrollEventThrottle}
          {...FLASHLIST_PERF_DEFAULTS}
          ListEmptyComponent={<EmptyState preset="no_notifications" />}
        />
      )}
    </MorphRefreshScrollSurface>
  );
}

function useNotificationItemStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      item: {
        flexDirection: "row",
        alignItems: "flex-start",
        paddingHorizontal: space.md,
        paddingVertical: space.md,
        gap: space.smd,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      iconWrap: {
        width: 44,
        height: 44,
        borderRadius: radii.lg,
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      },
      itemContent: { flex: 1, gap: 2 },
      itemBody: { marginTop: 2 },
      meta: { alignItems: "flex-end", gap: space.sm, minWidth: 36 },
      unreadDot: { width: 9, height: 9, borderRadius: 5 },
    })
  );
}

function useNotificationListStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      center: { flex: 1, alignItems: "center", justifyContent: "center" },
      list: { paddingBottom: space.xl, backgroundColor: palette.background },
      sectionHeader: {
        paddingHorizontal: space.md,
        paddingTop: space.md,
        paddingBottom: space.xs,
        backgroundColor: palette.surface,
      },
    })
  );
}
