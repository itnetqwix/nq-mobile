import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { meetingTheme } from "../meetingTheme";
import { Icon } from "@/components/ui";

type Props = {
  message: string;
  variant?: "info" | "success" | "warning";
  onDismiss?: () => void;
  topOffset?: number;
};

export function MeetingJoinBanner({
  message,
  variant = "info",
  onDismiss,
  topOffset = 56,
}: Props) {
  return (
    <View style={[styles.wrap, { top: topOffset }]} pointerEvents="box-none">
      <View
        style={[
          styles.card,
          variant === "success" && styles.cardSuccess,
          variant === "warning" && styles.cardWarning,
        ]}
      >
        <Icon
          name={
            variant === "success"
              ? "checkmark-circle"
              : variant === "warning"
                ? "alert-circle-outline"
                : "people-outline"
          }
          size={18}
          color={
            variant === "success"
              ? meetingTheme.success
              : variant === "warning"
                ? meetingTheme.joinBannerWarning
                : meetingTheme.navy
          }
        />
        <Text style={styles.text}>{message}</Text>
        {onDismiss ? (
          <Pressable onPress={onDismiss} hitSlop={8} accessibilityLabel="Dismiss">
            <Icon name="close" size={18} color={meetingTheme.textMuted} />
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
    zIndex: 55,
    elevation: 8,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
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
    flex: 1,
    fontSize: 13,
    color: meetingTheme.text,
    lineHeight: 18,
  },
});
