import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/ui";
import { typography } from "../../theme";

type Props = {
  loading?: boolean;
  success?: boolean;
  /** Shown next to the spinner / checkmark so the CTA never feels mute. */
  label?: string;
  color: string;
  children: React.ReactNode;
};

/** Spinner → checkmark for pay / submit buttons. Prefer `loading` over `success`. */
export function LoadingSuccessLabel({ loading, success, label, color, children }: Props) {
  if (loading) {
    return (
      <View style={styles.row} accessibilityRole="progressbar">
        <ActivityIndicator color={color} />
        {label ? (
          <Text style={[styles.label, { color }]} maxFontSizeMultiplier={1.35}>
            {label}
          </Text>
        ) : null}
      </View>
    );
  }
  if (success) {
    return (
      <View style={styles.row}>
        <Icon name="checkmark-circle" size={22} color={color} />
        {label ? (
          <Text style={[styles.label, { color }]} maxFontSizeMultiplier={1.35}>
            {label}
          </Text>
        ) : null}
      </View>
    );
  }
  return <>{children}</>;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  label: { ...typography.button },
});
