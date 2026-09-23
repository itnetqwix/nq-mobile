import React, { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useActiveCallSessionId } from "../../features/calling/activeCallRegistry";
import { usePendingChatQueueCount } from "../../features/chats/lib/offlineChatQueue";
import { usePendingOfflineActionCount } from "../../lib/offline/offlineActionQueue";
import { useNetworkOnline } from "../../lib/networkStatusStore";
import { haptics } from "../../lib/haptics";
import { useThemeColors, useThemedStyles } from "../../theme";
import { Icon } from "@/components/ui";

const RECONNECTED_HOLD_MS = 2000;

/**
 * Slim top-bar banner when the device looks offline (or briefly after
 * reconnect while flushing queues). Hidden during an active live lesson —
 * the in-call NetworkLessonBanner owns that UX.
 */
export function NetworkStatusBanner() {
  const { t } = useAppTranslation();
  const online = useNetworkOnline();
  const insets = useSafeAreaInsets();
  const pendingChat = usePendingChatQueueCount();
  const pendingActions = usePendingOfflineActionCount();
  const inCall = useActiveCallSessionId() != null;
  const translate = useRef(new Animated.Value(-60)).current;
  const wasOffline = useRef(false);
  const [showReconnected, setShowReconnected] = useState(false);
  const c = useThemeColors();
  const styles = useStyles();

  const pendingCount = pendingChat + pendingActions;

  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      setShowReconnected(false);
      return;
    }
    if (wasOffline.current) {
      wasOffline.current = false;
      setShowReconnected(true);
      haptics.success();
      const id = setTimeout(() => setShowReconnected(false), RECONNECTED_HOLD_MS);
      return () => clearTimeout(id);
    }
  }, [online]);

  const visible = !inCall && (!online || showReconnected || (online && pendingCount > 0));

  useEffect(() => {
    Animated.spring(translate, {
      toValue: visible ? 0 : -60 - insets.top,
      useNativeDriver: true,
      damping: 14,
      stiffness: 140,
    }).start();
  }, [visible, insets.top, translate]);

  if (inCall) return null;
  if (online && !showReconnected && pendingCount === 0) return null;

  let label: string;
  if (!online) {
    label =
      pendingCount > 0
        ? t("networkBanner.offlineQueued", {
            count: pendingCount,
            defaultValue: `You're offline · ${pendingCount} item${pendingCount === 1 ? "" : "s"} queued`,
          })
        : t("networkBanner.offline", {
            defaultValue: "You're offline — we'll retry automatically",
          });
  } else if (showReconnected && pendingCount === 0) {
    label = t("networkBanner.backOnline", { defaultValue: "Back online" });
  } else if (pendingCount > 0) {
    label = t("networkBanner.sendingQueued", {
      count: pendingCount,
      defaultValue: `Reconnected · sending ${pendingCount} queued item${pendingCount === 1 ? "" : "s"}`,
    });
  } else {
    label = t("networkBanner.backOnline", { defaultValue: "Back online" });
  }

  const iconName = !online
    ? "cloud-offline-outline"
    : showReconnected && pendingCount === 0
      ? "checkmark-circle"
      : "cloud-upload-outline";

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.wrap,
        {
          paddingTop: insets.top + 6,
          transform: [{ translateY: translate }],
        },
      ]}
      accessibilityLiveRegion="polite"
    >
      <View
        style={[
          styles.pill,
          online && showReconnected ? { backgroundColor: c.success } : null,
        ]}
      >
        <Icon name={iconName} size={14} color={c.textInverse} />
        <Text style={styles.text}>{label}</Text>
      </View>
    </Animated.View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      wrap: {
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        paddingBottom: 8,
        alignItems: "center",
        zIndex: 1000,
      },
      pill: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 999,
        backgroundColor: c.neutral900,
        gap: 6,
        shadowColor: c.overlayVideo,
        shadowOpacity: 0.22,
        shadowOffset: { width: 0, height: 6 },
        shadowRadius: 14,
        elevation: 6,
      },
      text: {
        color: c.textInverse,
        fontSize: 12,
        fontWeight: "600",
      },
    })
  );
}
