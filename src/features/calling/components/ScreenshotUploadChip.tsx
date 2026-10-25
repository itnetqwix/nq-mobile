import React from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/ui";
import { meetingTheme } from "../meetingTheme";
import { radii, space } from "../../../theme";

/**
 * Non-blocking screenshot status. The details sheet is full-screen, so opening it right after
 * capture locked the trainer out of the lesson while the upload ran. This small thumbnail only
 * captures touches on itself; tap it to add a caption.
 */
export function ScreenshotUploadChip({
  previewUri,
  uploading,
  onPress,
}: {
  previewUri: string;
  uploading: boolean;
  onPress: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { top: insets.top + 56, right: space.md }]}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Screenshot captured. Tap to add a description"
        style={styles.chip}
      >
        <Image source={{ uri: previewUri }} style={styles.thumb} />
        <View style={styles.badge}>
          {uploading ? (
            <ActivityIndicator size="small" color={meetingTheme.chromeIcon} />
          ) : (
            <Icon name="checkmark" size={14} color={meetingTheme.chromeIcon} />
          )}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: "absolute",
    zIndex: 60,
    elevation: 12,
  },
  chip: {
    width: 64,
    height: 48,
    borderRadius: radii.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
    backgroundColor: "#000",
  },
  thumb: { width: "100%", height: "100%" },
  badge: {
    position: "absolute",
    right: 3,
    bottom: 3,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
  },
});
