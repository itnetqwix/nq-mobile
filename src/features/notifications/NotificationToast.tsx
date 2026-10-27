import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeOutUp,
  SlideInUp,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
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
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import {
  durations,
  radii,
  space,
  themedShadow,
  typography,
  useTheme,
  useThemeColors,
  useThemedStyles,
} from "../../theme";
import { notificationVisual } from "./lib/notificationVisuals";
import {
  IncomingNotification,
  useNotifications,
} from "./NotificationContext";
import { localizeNotificationItem } from "../../lib/intl/notificationCopy";
import { Icon, type IconName } from "@/components/ui";

const AUTO_DISMISS_MS = 5500;

/**
 * Floating notification stack. Web parity with
 * `nq-frontend-main/app/components/notification-popup`, but mobile gets a
 * proper queue (max 3) so rapid lifecycle events (booking confirmed + peer
 * joined + 5-min warning) no longer clobber each other.
 *
 * Tapping a row deep-links to the relevant screen when routing metadata is
 * available; otherwise it opens the inbox. The close button drops just that
 * entry. Each toast auto-dismisses after `AUTO_DISMISS_MS`, shown as a thin
 * countdown line, and can be swiped up to dismiss early.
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
  const reduceMotion = useReduceMotion();
  const localized = useMemo(
    () => localizeNotificationItem(toast as Record<string, unknown>),
    [toast, i18n.language]
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  const dragY = useSharedValue(0);
  const countdown = useSharedValue(1);

  const clearTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);
  const dismiss = useCallback(() => {
    clearTimer();
    dismissRef.current();
  }, [clearTimer]);

  useEffect(() => {
    haptics.tap();
    countdown.value = withTiming(0, { duration: AUTO_DISMISS_MS, easing: Easing.linear });
    timerRef.current = setTimeout(() => dismissRef.current(), AUTO_DISMISS_MS);
    return clearTimer;
  }, [countdown, clearTimer]);

  const swipeUp = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .onUpdate((e) => {
      dragY.value = Math.min(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY < -36 || e.velocityY < -500) {
        dragY.value = withTiming(-120, { duration: durations.fast });
        runOnJS(dismiss)();
      } else {
        dragY.value = withSpring(0, { damping: 20, stiffness: 320 });
      }
    });

  const senderName = toast.sender?.name ?? t("notifications.appName");
  const senderAvatar = getS3ImageUrl(toast.sender?.profile_picture ?? "");
  const visual = notificationVisual(localized.title as string | undefined, c);

  const handleOpen = () => {
    clearTimer();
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

  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));
  const countdownStyle = useAnimatedStyle(() => ({ width: `${countdown.value * 100}%` }));

  return (
    <Animated.View
      style={[styles.row, { transform: [{ scale: baseScale }] }]}
      entering={reduceMotion ? undefined : SlideInUp.springify().damping(18).stiffness(220)}
      exiting={reduceMotion ? undefined : FadeOutUp.duration(durations.base)}
    >
      <GestureDetector gesture={swipeUp}>
        <Animated.View style={dragStyle}>
          <Pressable
            style={styles.banner}
            onPress={handleOpen}
            accessibilityRole="button"
            accessibilityLabel={t("notifications.openToastA11y", {
              title: (localized.title as string) ?? "",
            })}
          >
            {senderAvatar ? (
              <ImageWithSkeleton
                uri={senderAvatar}
                width={40}
                height={40}
                borderRadius={20}
                style={styles.avatar}
                accessibilityLabel={`${senderName} avatar`}
              />
            ) : (
              <View style={[styles.avatar, styles.avatarFb, { backgroundColor: visual.bg }]}>
                <Icon name={visual.icon} size={22} color={visual.fg} />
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
                dismiss();
              }}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel={t("notifications.dismissA11y")}
            >
              <Icon name="close" size={16} color={c.textMuted} />
            </Pressable>
            <View style={styles.countdownTrack} pointerEvents="none">
              <Animated.View
                style={[styles.countdownFill, { backgroundColor: visual.fg }, countdownStyle]}
              />
            </View>
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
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
        gap: space.sm,
      },
      row: { width: "100%" },
      banner: {
        width: "100%",
        flexDirection: "row",
        alignItems: "center",
        gap: space.smd,
        borderRadius: radii.xl,
        paddingHorizontal: space.smd,
        paddingVertical: space.smd,
        backgroundColor: c.surfaceElevated,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: c.border,
        overflow: "hidden",
        ...themedShadow("lg", isDark),
      },
      avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: c.surfaceMuted,
      },
      avatarFb: { alignItems: "center", justifyContent: "center" },
      text: { flex: 1 },
      title: { ...typography.subtitle, color: c.textHeading },
      body: { ...typography.caption, color: c.textMuted, marginTop: 2 },
      closeBtn: {
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: c.surfaceMuted,
      },
      countdownTrack: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2 },
      countdownFill: { height: 2, opacity: 0.55 },
    })
  );
}
