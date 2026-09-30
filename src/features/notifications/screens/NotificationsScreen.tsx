import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { FlashList } from "@shopify/flash-list";
import React, { useCallback, useMemo } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { NotificationRowSkeleton, EmptyState, MorphRefreshScrollSurface, SkeletonGroup } from "../../../components/ui";
import {
  FLASHLIST_PERF_DEFAULTS,
} from "../../../lib/lists/flatListPerf";
import type { RootStackParamList } from "../../../navigation/types";
import {
  buildNotificationRoute,
  navigateNotificationRoute,
} from "../../../lib/notifications/notificationRouting";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
import { useFloatingTabBarBottomInset } from "../../../navigation/useFloatingTabBarBottomInset";
import { flatListKeyExtractor } from "../../../lib/lists/trainerListUtils";
import { fetchNotifications } from "../../home/api/homeApi";
import { useNotifications } from "../NotificationContext";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { localizeNotificationItem } from "../../../lib/intl/notificationCopy";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { haptics } from "../../../lib/haptics";
import { Icon, type IconName } from "@/components/ui";

function getNotificationIcon(title?: string): IconName {
  const t = (title ?? "").toLowerCase();
  if (t.includes("book") || t.includes("session")) return "calendar-outline";
  if (t.includes("message") || t.includes("chat")) return "chatbubble-outline";
  if (t.includes("accept") || t.includes("confirm")) return "checkmark-circle-outline";
  if (t.includes("cancel") || t.includes("reject")) return "close-circle-outline";
  if (t.includes("payment") || t.includes("transaction")) return "wallet-outline";
  return "notifications-outline";
}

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
  const styles = useNotificationItemStyles();
  const localized = useMemo(
    () => localizeNotificationItem(item as Record<string, unknown>),
    [item, i18n.language]
  );
  const icon = getNotificationIcon(localized.title as string | undefined);
  const isRead = localized?.isRead ?? localized?.is_read ?? false;
  const bodyText = localized?.body ?? localized?.description ?? "";

  return (
    <FadeInView index={index} direction="down">
      <Pressable
        style={({ pressed }) => [
          styles.item,
          !isRead && styles.itemUnread,
          pressed && styles.itemPressed,
        ]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t("notifications.openA11y", {
          title: (localized?.title as string) ?? t("notifications.notificationDefault"),
        })}
      >
        <View style={styles.iconWrap}>
          <Icon name={icon} size={22} color={c.iconPrimary} />
        </View>
        <View style={styles.itemContent}>
          {!!localized?.title && (
            <Text style={[styles.itemTitle, !isRead && styles.itemTitleBold]}>
              {localized.title as string}
            </Text>
          )}
          {!!bodyText && (
            <Text style={styles.itemBody} numberOfLines={3}>
              {bodyText as string}
            </Text>
          )}
          {!!localized?.createdAt && (
            <Text style={styles.itemTime}>{timeAgo(localized.createdAt as string, t)}</Text>
          )}
        </View>
        {!isRead && <View style={styles.unreadDot} />}
        <Icon name="chevron-forward" size={16} color={c.textMuted} style={styles.chev} />
      </Pressable>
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
          data={notifications}
          keyExtractor={flatListKeyExtractor}
          renderItem={({ item, index }) => (
            <NotificationItem
              item={item}
              index={index}
              onPress={() => handleNotificationPress(item)}
            />
          )}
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
        gap: space.sm,
        backgroundColor: palette.surfaceElevated,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      itemUnread: { backgroundColor: palette.brandAccentSubtle },
      itemPressed: { opacity: 0.85 },
      chev: { marginLeft: 4 },
      iconWrap: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: palette.brandSubtle,
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      },
      itemContent: { flex: 1 },
      itemTitle: { ...typography.bodyMd, color: palette.textSecondary },
      itemTitleBold: { fontWeight: "700", color: palette.text },
      itemBody: { ...typography.bodySm, color: palette.textMuted, marginTop: 2 },
      itemTime: { ...typography.caption, color: palette.textMuted, marginTop: 4 },
      unreadDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: palette.iconPrimary,
        marginTop: 6,
      },
    })
  );
}

function useNotificationListStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      center: { flex: 1, alignItems: "center", justifyContent: "center" },
      list: { paddingBottom: space.xl, backgroundColor: palette.background },
    })
  );
}
