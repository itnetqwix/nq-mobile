import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { meetingTheme } from "../meetingTheme";
import type { LessonNetworkMode } from "../hooks/useAdaptiveLessonNetwork";
import { shouldShowNetworkBanner } from "../networkLessonBannerLogic";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";

type Props = {
  mode: LessonNetworkMode;
  videoPausedForNetwork: boolean;
  partnerQualityLabel?: string | null;
  usingRelay?: boolean;
  onTurnVideoBackOn?: () => void;
  onDismiss?: () => void;
  topOffset?: number;
};

const VIDEO_PAUSED_AUTO_DISMISS_MS = 6000;
const RESTORED_HOLD_MS = 2200;

/**
 * Meet/Zoom-style toast when video was auto-paused or the link is offline.
 * Fair/slow and partner-weak stay in the quality pill / tile only.
 */
export function NetworkLessonBanner({
  mode,
  videoPausedForNetwork,
  partnerQualityLabel,
  onTurnVideoBackOn,
  onDismiss,
  topOffset = 108,
}: Props) {
  const { t } = useAppTranslation();
  const isOffline = mode === "offline";
  const visible = shouldShowNetworkBanner({
    mode,
    videoPausedForNetwork,
    partnerQualityLabel,
  });
  const wasOffline = useRef(false);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    if (isOffline) {
      wasOffline.current = true;
      setRestored(false);
      return;
    }
    if (wasOffline.current) {
      wasOffline.current = false;
      setRestored(true);
      const id = setTimeout(() => setRestored(false), RESTORED_HOLD_MS);
      return () => clearTimeout(id);
    }
  }, [isOffline]);

  useEffect(() => {
    if (!visible || !onDismiss || isOffline || !videoPausedForNetwork) return;
    const id = setTimeout(onDismiss, VIDEO_PAUSED_AUTO_DISMISS_MS);
    return () => clearTimeout(id);
  }, [visible, isOffline, videoPausedForNetwork, onDismiss]);

  if (!visible && !restored) return null;

  if (restored && !visible) {
    return (
      <View style={[styles.wrap, { top: topOffset }]} pointerEvents="none">
        <View
          style={[styles.chip, styles.chipRestored]}
          accessibilityRole="text"
          accessibilityLiveRegion="polite"
        >
          <Icon name="checkmark-circle" size={16} color={meetingTheme.white} />
          <View style={styles.copy}>
            <Text style={styles.label} numberOfLines={1}>
              {t("calling.network.restored", { defaultValue: "Connection restored" })}
            </Text>
          </View>
        </View>
      </View>
    );
  }

  if (!visible) return null;

  const title = isOffline
    ? t("calling.network.noConnection", { defaultValue: "No connection" })
    : t("calling.network.videoPaused", { defaultValue: "Video paused" });
  const subtitle = isOffline
    ? t("calling.network.reconnectingHint", {
        defaultValue: "Reconnecting… the timer may pause",
      })
    : t("calling.network.videoPausedHint", {
        defaultValue: "Video paused to save bandwidth",
      });

  return (
    <View style={[styles.wrap, { top: topOffset }]} pointerEvents="box-none">
      <View style={styles.chip} accessibilityRole="text" accessibilityLiveRegion="polite">
        {isOffline ? (
          <ActivityIndicator size="small" color={meetingTheme.white} />
        ) : (
          <Icon name="videocam-off-outline" size={16} color={meetingTheme.white} />
        )}
        <View style={styles.copy}>
          <Text style={styles.label} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        </View>
        {videoPausedForNetwork && !isOffline && onTurnVideoBackOn ? (
          <Pressable
            onPress={onTurnVideoBackOn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("calling.network.turnOn")}
          >
            <Text style={styles.action}>{t("calling.network.turnOn")}</Text>
          </Pressable>
        ) : null}
        {!isOffline && onDismiss ? (
          <Pressable onPress={onDismiss} hitSlop={8} accessibilityLabel={t("calling.network.dismiss")}>
            <Icon name="close" size={16} color={meetingTheme.textOnDark70} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 22,
    alignItems: "center",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: "100%",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: meetingTheme.pillBgExpanded,
    borderWidth: 1,
    borderColor: meetingTheme.borderOnDark25,
  },
  chipRestored: {
    backgroundColor: "rgba(34, 120, 70, 0.92)",
    borderColor: "rgba(255,255,255,0.2)",
  },
  copy: {
    flexShrink: 1,
    flexGrow: 1,
    minWidth: 0,
  },
  label: {
    color: meetingTheme.white,
    fontSize: 13,
    fontWeight: "700",
  },
  subtitle: {
    marginTop: 2,
    color: meetingTheme.textOnDark70,
    fontSize: 11,
    fontWeight: "500",
    lineHeight: 14,
  },
  action: {
    color: meetingTheme.white,
    fontSize: 13,
    fontWeight: "800",
    textDecorationLine: "underline",
  },
});
