import React from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { immersiveMediaColors, useThemedStyles } from "../../theme";

type Props = {
  /** Shown under the spinner (omit for compact inline use). */
  message?: string;
  size?: "compact" | "full";
  /** Light spinner only — no status card (clips / in-call video). */
  variant?: "branded" | "minimal";
  /** Block duplicate taps while an opening action is in progress. */
  blocking?: boolean;
  style?: ViewStyle;
};

/**
 * Media loading surface. Brand artwork is intentionally omitted so loading
 * feedback stays calm and the media remains the visual focus.
 */
export function MediaLoadingOverlay({
  message = "Loading",
  size = "full",
  variant = "branded",
  blocking = false,
  style,
}: Props) {
  const styles = useStyles();

  if (variant === "minimal") {
    return (
      <View
        style={[styles.overlayMinimal, blocking && styles.blocking, style]}
        pointerEvents={blocking ? "auto" : "none"}
      >
        <ActivityIndicator size="small" color={immersiveMediaColors.textMuted} />
        {message ? (
          <Text style={styles.minimalLabel} numberOfLines={1}>
            {message}
          </Text>
        ) : null}
      </View>
    );
  }

  const compact = size === "compact";

  return (
    <View
      style={[styles.overlay, blocking && styles.blocking, style]}
      pointerEvents={blocking ? "auto" : "none"}
      accessibilityRole="progressbar"
      accessibilityLabel={message || "Loading media"}
      accessibilityLiveRegion="polite"
    >
      <View style={[styles.card, compact && styles.cardCompact]}>
        <ActivityIndicator
          size={compact ? "small" : "large"}
          color={immersiveMediaColors.brandTextOn}
        />
        {message && message.length > 0 ? (
          <Text style={[styles.label, compact && styles.labelCompact]} numberOfLines={1}>
            {message}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      overlayMinimal: {
        ...StyleSheet.absoluteFillObject,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(0,0,0,0.42)",
        gap: 8,
      },
      minimalLabel: {
        color: "rgba(255,255,255,0.88)",
        fontSize: 12,
        fontWeight: "600",
      },
      overlay: {
        ...StyleSheet.absoluteFillObject,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(8,12,28,0.55)",
      },
      blocking: {
        zIndex: 999,
        elevation: 20,
      },
      card: {
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        paddingHorizontal: 22,
        paddingVertical: 18,
        borderRadius: 16,
        backgroundColor: "rgba(0,0,80,0.72)",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.12)",
        minWidth: 132,
      },
      cardCompact: {
        paddingHorizontal: 0,
        paddingVertical: 0,
        minWidth: 0,
        gap: 0,
        backgroundColor: "transparent",
        borderWidth: 0,
      },
      label: {
        color: "rgba(255,255,255,0.92)",
        fontSize: 13,
        fontWeight: "700",
        letterSpacing: 0.3,
      },
      labelCompact: {
        fontSize: 11,
      },
    })
  );
}
