import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { meetingTheme } from "../meetingTheme";
import { Icon } from "@/components/ui";

type Props = {
  message: string;
  variant?: "info" | "success" | "warning";
  /** Progress states ("Loading videos…", "Waiting for …"): spinner instead of a status icon. */
  loading?: boolean;
  onDismiss?: () => void;
  topOffset?: number;
};

export function MeetingJoinBanner({
  message,
  variant = "info",
  loading = false,
  onDismiss,
  topOffset = 56,
}: Props) {
  // Warning sits on a light cream card — dark ink. Info/success sit on dark chrome — light ink.
  const onLight = variant === "warning";
  const ink = onLight ? meetingTheme.chromeIcon : meetingTheme.text;
  const inkMuted = onLight ? meetingTheme.chromeTextMuted : meetingTheme.textMuted;
  const iconColor =
    variant === "success"
      ? meetingTheme.success
      : variant === "warning"
        ? meetingTheme.joinBannerWarning
        : meetingTheme.navy;

  return (
    <View style={[styles.wrap, { top: topOffset }]} pointerEvents="box-none">
      <View
        style={[
          styles.card,
          variant === "success" && styles.cardSuccess,
          variant === "warning" && styles.cardWarning,
        ]}
        // Status notices (info) are not failures — keep alert for real warnings only.
        accessibilityRole={variant === "warning" ? "alert" : "text"}
        accessibilityLiveRegion="polite"
      >
        {loading ? (
          <ActivityIndicator size="small" color={iconColor} />
        ) : (
          <Icon
            name={
              variant === "success"
                ? "checkmark-circle"
                : variant === "warning"
                  ? "alert-circle-outline"
                  : "people-outline"
            }
            size={18}
            color={iconColor}
          />
        )}
        <Text style={[styles.text, { color: ink }]}>{message}</Text>
        {onDismiss ? (
          <Pressable onPress={onDismiss} hitSlop={8} accessibilityLabel="Dismiss">
            <Icon name="close" size={18} color={inkMuted} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 55,
    elevation: 8,
    alignItems: "center",
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    maxWidth: 420,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: meetingTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: meetingTheme.border,
    shadowColor: meetingTheme.pipShadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 6,
    elevation: 3,
  },
  cardSuccess: {
    borderColor: meetingTheme.joinBannerSuccessBorder,
  },
  cardWarning: {
    borderColor: meetingTheme.joinBannerWarningBorder,
    backgroundColor: meetingTheme.joinBannerWarningBg,
  },
  text: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
  },
});
