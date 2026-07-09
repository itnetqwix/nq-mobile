import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useThemeColors, useThemedStyles } from "../../../theme";

type Props = {
  onPress: () => void;
  color?: string;
  unreadCount?: number;
  accessibilityLabel: string;
};

/** Bell icon with optional unread dot for the locker / dashboard header. */
export function NotificationBellButton({
  onPress,
  color,
  unreadCount = 0,
  accessibilityLabel,
}: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const iconColor = color ?? c.brandNavy;
  const showDot = unreadCount > 0;

  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      style={styles.hit}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
    >
      <Ionicons name="notifications-outline" size={24} color={iconColor} />
      {showDot ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      hit: { padding: 4, position: "relative" },
      dot: {
        position: "absolute",
        top: 4,
        right: 4,
        width: 9,
        height: 9,
        borderRadius: 5,
        backgroundColor: c.danger,
        borderWidth: 1.5,
        borderColor: c.surfaceElevated,
      },
    })
  );
}
