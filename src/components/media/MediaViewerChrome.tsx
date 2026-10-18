import React from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { immersiveMediaColors, layout, space, typography, useThemedStyles } from "../../theme";
import { Icon } from "@/components/ui";

type Props = {
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onOpenExternal?: () => void;
  rightSlot?: React.ReactNode;
  style?: ViewStyle;
};

/** Shared dark chrome for fullscreen media modals. */
export function MediaViewerChrome({
  title,
  subtitle,
  onClose,
  onOpenExternal,
  rightSlot,
  style,
}: Props) {
  const styles = useStyles();

  return (
    <View style={[styles.bar, style]}>
      <Pressable
        onPress={onClose}
        style={styles.iconBtn}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Close"
      >
        <Icon name="chevron-down" size={28} color={immersiveMediaColors.brandTextOn} />
      </Pressable>

      <View style={styles.titleCol}>
        {title ? (
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {rightSlot ? (
        <View style={styles.rightSlot}>{rightSlot}</View>
      ) : null}
      {onOpenExternal ? (
        <Pressable
          onPress={onOpenExternal}
          style={styles.iconBtn}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Open in browser"
        >
          <Icon name="open-outline" size={22} color={immersiveMediaColors.brandTextOn} />
        </Pressable>
      ) : !rightSlot ? (
        <View style={styles.iconSpacer} />
      ) : null}
    </View>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      bar: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingHorizontal: space.md,
        paddingBottom: space.sm,
        backgroundColor: "rgba(0,0,0,0.92)",
      },
      titleCol: { flex: 1, minWidth: 0 },
      title: { ...typography.titleSm, color: immersiveMediaColors.brandTextOn, fontWeight: "700" },
      subtitle: { ...typography.caption, color: "rgba(255,255,255,0.72)", marginTop: 2 },
      iconBtn: {
        width: layout.minTapTarget,
        height: layout.minTapTarget,
        alignItems: "center",
        justifyContent: "center",
      },
      iconSpacer: { width: layout.minTapTarget },
      rightSlot: { flexDirection: "row", alignItems: "center", gap: 2, marginLeft: "auto" },
    })
  );
}
