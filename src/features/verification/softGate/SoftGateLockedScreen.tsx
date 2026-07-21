import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { space, typography, useThemeColors } from "../../../theme";

type Props = {
  title: string;
  subtitle?: string;
};

/** Soft-gate placeholder for locked tabs / surfaces. */
export function SoftGateLockedScreen({ title, subtitle }: Props) {
  const c = useThemeColors();
  return (
    <View style={[styles.wrap, { backgroundColor: c.background }]}>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={[styles.iconWrap, { backgroundColor: c.surfaceSecondary }]}>
          <Ionicons name="lock-closed" size={28} color={c.textSecondary} />
        </View>
        <Text style={[typography.titleMd, { color: c.text, textAlign: "center" }]}>{title}</Text>
        <Text style={[typography.body, { color: c.textSecondary, textAlign: "center", marginTop: space.sm }]}>
          {subtitle || "Available after your profile is confirmed."}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: space.lg,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.xl,
    alignItems: "center",
    gap: space.sm,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.sm,
  },
});
