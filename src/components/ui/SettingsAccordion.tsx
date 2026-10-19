/**
 * Settings section: readable heading + optional hint over an outlined card.
 * Always visible by default; pass `collapsible` for long groups.
 */

import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { haptics } from "../../lib/haptics";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { Card } from "./Card";
import { Icon } from "./Icon";

type Props = {
  label: string;
  /** Shown when collapsed (e.g. current theme). */
  summary?: string;
  defaultOpen?: boolean;
  /** Opt-in collapsing for long groups. Default: always-visible section. */
  collapsible?: boolean;
  /** Controlled open state for collapsible sections (e.g. reveal from search). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onLayout?: (e: LayoutChangeEvent) => void;
  children: React.ReactNode;
};

export function SettingsAccordion({
  label,
  summary,
  defaultOpen = false,
  collapsible = false,
  open: openProp,
  onOpenChange,
  onLayout,
  children,
}: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const [openState, setOpenState] = useState(defaultOpen);
  const open = collapsible ? (openProp ?? openState) : true;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      <Pressable
        onPress={
          collapsible
            ? () => {
                haptics.select();
                setOpen(!open);
              }
            : undefined
        }
        disabled={!collapsible}
        accessibilityRole={collapsible ? "button" : "header"}
        accessibilityState={collapsible ? { expanded: open } : undefined}
        style={({ pressed }) => [styles.header, pressed && { opacity: 0.88 }]}
      >
        <View style={styles.headerText}>
          <Text style={[styles.label, { color: c.text }]}>{label}</Text>
          {summary ? (
            <Text style={[styles.summary, { color: c.textMuted }]} numberOfLines={2}>
              {summary}
            </Text>
          ) : null}
        </View>
        {collapsible ? (
          <Icon
            name={open ? "chevron-up" : "chevron-down"}
            size={18}
            color={c.textMuted}
          />
        ) : null}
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
      wrap: { marginTop: space.md },
      header: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingBottom: space.sm,
        paddingHorizontal: space.xs,
        minHeight: 44,
        gap: space.sm,
      },
      headerText: { flex: 1, gap: 2, minWidth: 0 },
      label: { ...typography.titleSm },
      summary: { ...typography.caption },
      card: {
        borderRadius: radii.md,
        overflow: "hidden",
      },
    })
  );
}
