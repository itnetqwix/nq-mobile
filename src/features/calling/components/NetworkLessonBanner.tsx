import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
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

/**
 * Meet/Zoom-style one-line toast when video was auto-paused or the link is offline.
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
  const visible = shouldShowNetworkBanner({
    mode,
    videoPausedForNetwork,
    partnerQualityLabel,
  });
  const isOffline = mode === "offline";

  useEffect(() => {
    if (!visible || !onDismiss || isOffline || !videoPausedForNetwork) return;
    const id = setTimeout(onDismiss, VIDEO_PAUSED_AUTO_DISMISS_MS);
    return () => clearTimeout(id);
  }, [visible, isOffline, videoPausedForNetwork, onDismiss]);

  if (!visible) return null;

  const label = isOffline
    ? t("calling.network.noConnection", { defaultValue: "No connection" })
    : t("calling.network.videoPaused", { defaultValue: "Video paused" });

  return (
    <View style={[styles.wrap, { top: topOffset }]} pointerEvents="box-none">
      <View style={styles.chip} accessibilityRole="text" accessibilityLiveRegion="polite">
        <Icon
          name={isOffline ? "cloud-offline-outline" : "videocam-off-outline"}
          size={16}
          color={meetingTheme.white}
        />
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        {videoPausedForNetwork && onTurnVideoBackOn ? (
          <Pressable
            onPress={onTurnVideoBackOn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("calling.network.turnOn")}
          >
            <Text style={styles.action}>{t("calling.network.turnOn")}</Text>
          </Pressable>
        ) : null}
        {onDismiss ? (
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
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: meetingTheme.pillBgExpanded,
    borderWidth: 1,
    borderColor: meetingTheme.borderOnDark25,
  },
  label: {
    flexShrink: 1,
    color: meetingTheme.white,
    fontSize: 13,
    fontWeight: "600",
  },
  action: {
    color: meetingTheme.white,
    fontSize: 13,
    fontWeight: "800",
    textDecorationLine: "underline",
  },
});
