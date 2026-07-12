/**
 * Collapsible settings group — denser Settings UX with nested sections.
 */

import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { haptics } from "../../lib/haptics";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { Card } from "./Card";

type Props = {
  label: string;
  /** Shown when collapsed (e.g. current theme). */
  summary?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
};

export function SettingsAccordion({
  label,
  summary,
  defaultOpen = false,
  children,
}: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const [open, setOpen] = useState(defaultOpen);

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => {
          haptics.select();
          setOpen((v) => !v);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.header, pressed && { opacity: 0.88 }]}
      >
        <View style={styles.headerText}>
          <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
          {!open && summary ? (
            <Text style={[styles.summary, { color: c.text }]} numberOfLines={1}>
              {summary}
            </Text>
          ) : null}
        </View>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={16}
          color={c.textMuted}
        />
      </Pressable>
      {open ? (
        <Card variant="outlined" padding={0} style={styles.card}>
          {children}
        </Card>
      ) : null}
    </View>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      wrap: { marginBottom: space.xs },
      header: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingVertical: 8,
        paddingHorizontal: 2,
        minHeight: 36,
        gap: space.sm,
      },
      headerText: { flex: 1, gap: 1, minWidth: 0 },
      label: {
        ...typography.caption,
        fontWeight: "700",
        textTransform: "uppercase",
        letterSpacing: 0.6,
      },
      summary: {
        ...typography.bodySm,
        fontWeight: "500",
      },
      card: {
        borderRadius: radii.md,
        overflow: "hidden",
      },
    })
  );
}
