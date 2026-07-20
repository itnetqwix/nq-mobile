import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef } from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ImageWithSkeleton } from "../../components/ui";
import { haptics } from "../../lib/haptics";
import { getS3ImageUrl } from "../../lib/imageUtils";
import {
  buildNotificationRoute,
  navigateNotificationRoute,
} from "../../lib/notifications/notificationRouting";
import { navigateToNotifications } from "../../navigation/navigationRef";
import { listItemKey } from "../../lib/lists/trainerListUtils";
import {
  radii,
  themedShadow,
  typography,
  useTheme,
  useThemeColors,
  useThemedStyles,
  type AppColors,
} from "../../theme";
import {
  IncomingNotification,
  useNotifications,
} from "./NotificationContext";
import { localizeNotificationItem } from "../../lib/intl/notificationCopy";

const AUTO_DISMISS_MS = 5500;

/**
 * Floating notification stack. Web parity with
 * `nq-frontend-main/app/components/notification-popup`, but mobile gets a
 * proper queue (max 3) so rapid lifecycle events (booking confirmed + peer
 * joined + 5-min warning) no longer clobber each other.
 *
 * Tapping a row deep-links to the relevant screen when routing metadata is
 * available; otherwise it opens the inbox. The close button drops just that
 * entry. Each toast auto-dismisses after `AUTO_DISMISS_MS`.
 */
export function NotificationToast() {
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const { toastQueue, dismissToast } = useNotifications();

  if (toastQueue.length === 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { top: insets.top + 8, left: 12 + insets.left, right: 12 + insets.right }]}
    >
      {toastQueue.map((toast, idx) => (
        <ToastRow
          key={listItemKey(toast, idx, "toast-")}
          toast={toast}
          /** Older toasts shrink slightly so the freshest entry pops; the
           *  newest is at the bottom of the stack (idx === length - 1). */
          depth={toastQueue.length - 1 - idx}
          onDismiss={() => dismissToast(toast._id)}
        />
      ))}
    </View>
  );
}

function ToastRow({
  toast,
  depth,
  onDismiss,
}: {
  toast: IncomingNotification;
  depth: number;
  onDismiss: () => void;
}) {
  const { t, i18n } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const localized = useMemo(
    () => localizeNotificationItem(toast as Record<string, unknown>),
    [toast, i18n.language]
  );
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(-40)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    haptics.tap();
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.timing(slide, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    timerRef.current = setTimeout(() => {
      Animated.parallel([
        Animated.timing(fade, { toValue: 0, duration: 200, useNativeDriver: true }),
        Animated.timing(slide, { toValue: -40, duration: 200, useNativeDriver: true }),
      ]).start(onDismiss);
    }, AUTO_DISMISS_MS);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [fade, slide, onDismiss]);

  const senderName = toast.sender?.name ?? t("notifications.appName");
  const senderAvatar = getS3ImageUrl(toast.sender?.profile_picture ?? "");
  const icon = pickIcon(localized.title as string | undefined);
  const accent = pickAccent(c, localized.title as string | undefined);

  const handleOpen = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const bookingInfo = (toast.bookingInfo ?? {}) as Record<string, unknown>;
    const route = buildNotificationRoute({
      title: localized.title as string,
      bookingInfo,
      data: {
        ...bookingInfo,
        kind: bookingInfo.kind,
        category: bookingInfo.category,
        lessonId:
          bookingInfo.lessonId ?? bookingInfo.bookingId ?? bookingInfo.booking_id,
        conversationId: bookingInfo.conversationId,
        senderId: toast.sender?._id ?? bookingInfo.senderId,
        senderName: toast.sender?.name ?? bookingInfo.senderName,
      },
    });
    if (route && navigateNotificationRoute(route)) {
      onDismiss();
      return;
    }
    navigateToNotifications();
    onDismiss();
  };

  /** Older toasts scale down a touch so the newest entry visually leads. */
  const baseScale = depth === 0 ? 1 : 1 - Math.min(0.08, depth * 0.04);

  return (
    <Animated.View
      style={[
        styles.row,
        {
          opacity: fade,
          transform: [{ translateY: slide }, { scale: baseScale }],
        },
      ]}
    >
      <Pressable
        style={[styles.banner, { backgroundColor: accent }]}
        onPress={handleOpen}
        accessibilityRole="button"
        accessibilityLabel={t("notifications.openToastA11y", {
          title: (localized.title as string) ?? "",
        })}
      >
        {senderAvatar ? (
          <ImageWithSkeleton
            uri={senderAvatar}
            width={36}
            height={36}
            borderRadius={18}
            style={styles.avatar}
            accessibilityLabel={`${senderName} avatar`}
          />
        ) : (
          <View style={[styles.avatar, styles.avatarFb]}>
            <Ionicons name={icon} size={20} color={c.brandTextOn} />
          </View>
        )}
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {localized.title as string}
          </Text>
          <Text style={styles.body} numberOfLines={2}>
            {(localized.description as string) ||
              t("notifications.fromSender", { name: senderName })}
          </Text>
        </View>
        <Pressable
          hitSlop={10}
          onPress={(e) => {
            e.stopPropagation?.();
            if (timerRef.current) clearTimeout(timerRef.current);
            onDismiss();
          }}
          style={styles.closeBtn}
          accessibilityRole="button"
          accessibilityLabel={t("notifications.dismissA11y")}
        >
          <Ionicons name="close" size={18} color={c.brandTextOn} />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

function pickIcon(title?: string): keyof typeof Ionicons.glyphMap {
  const t = (title ?? "").toLowerCase();
  if (t.includes("join")) return "person-circle-outline";
  if (t.includes("left")) return "exit-outline";
  if (t.includes("minute") || t.includes("ended") || t.includes("reminder"))
    return "alarm-outline";
  if (t.includes("clip")) return "videocam-outline";
  if (t.includes("book") || t.includes("session")) return "calendar-outline";
  if (t.includes("message") || t.includes("chat")) return "chatbubble-outline";
  if (t.includes("accept") || t.includes("confirm"))
    return "checkmark-circle-outline";
  if (t.includes("cancel") || t.includes("reject")) return "close-circle-outline";
  if (t.includes("payment") || t.includes("transaction")) return "wallet-outline";
  if (t.includes("friend")) return "person-add-outline";
  if (t.includes("report") || t.includes("plan")) return "document-text-outline";
  return "notifications-outline";
}

function pickAccent(c: AppColors, title?: string): string {
  const t = (title ?? "").toLowerCase();
  if (t.includes("cancel") || t.includes("reject") || t.includes("declined")) {
    return c.danger;
  }
  if (t.includes("confirm") || t.includes("accepted") || t.includes("joined")) {
    return c.success;
  }
  if (t.includes("minute") || t.includes("reminder") || t.includes("warning")) {
    return c.info;
  }
  return c.brandNavy;
}

function useStyles() {
  const { scheme } = useTheme();
  const isDark = scheme === "dark";

  return useThemedStyles((c) =>
    StyleSheet.create({
      wrap: {
        position: "absolute",
        zIndex: 10_001,
        alignItems: "center",
        gap: 8,
      },
      row: { width: "100%" },
      banner: {
        width: "100%",
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        borderRadius: radii.md,
        paddingHorizontal: 12,
        paddingVertical: 10,
        ...themedShadow("lg", isDark),
      },
      avatar: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: c.chatDayPill,
      },
      avatarFb: { alignItems: "center", justifyContent: "center" },
      text: { flex: 1 },
      title: { ...typography.subtitle, color: c.brandTextOn, fontWeight: "800" },
      body: { ...typography.caption, color: c.brandTextOn, opacity: 0.92, marginTop: 2 },
      closeBtn: {
        padding: 4,
        borderRadius: 12,
        backgroundColor: c.chatDayPill,
      },
    })
  );
}
