import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useThemeColors } from "../../../theme";

/**
 * iOS has no screen-record block API, so a detected third-party recording
 * is handled by swapping the video surface for this placeholder instead
 * (Android relies on FLAG_SECURE, which already blanks the recorder output).
 */
export function CaptureBlackoutOverlay() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  return (
    <View style={styles.root}>
      <Icon name="eye-off-outline" size={32} color={c.brandTextOn} />
      <Text style={styles.text}>
        {t("capture.blackout.body", {
          defaultValue: "Video is hidden while screen recording is active.",
        })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 24,
    backgroundColor: "#000",
  },
  text: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
});
