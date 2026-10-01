import React from "react";
import { Pressable, StyleSheet } from "react-native";

import { meetingTheme } from "../meetingTheme";

export function MeetingTopToolButton({
  children,
  onPress,
  label,
  active,
  disabled,
}: {
  children: React.ReactNode;
  onPress: () => void;
  label: string;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        topToolStyles.btn,
        active && topToolStyles.btnActive,
        pressed && { opacity: 0.85 },
        disabled && { opacity: 0.45 },
      ]}
    >
      {children}
    </Pressable>
  );
}

const topToolStyles = StyleSheet.create({
  btn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: meetingTheme.chromeBtnBg,
    borderWidth: 1,
    borderColor: meetingTheme.chromeBorder,
  },
  btnActive: {
    borderColor: meetingTheme.chromeIcon,
  },
});
