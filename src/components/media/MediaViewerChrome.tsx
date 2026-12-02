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
  /** Put the title on its own full-width row under the action icons. */
  titleBelow?: boolean;
  style?: ViewStyle;
};

/** Shared dark chrome for fullscreen media modals. */
export function MediaViewerChrome({
  title,
  subtitle,
  onClose,
  onOpenExternal,
  rightSlot,
  titleBelow,
  style,
}: Props) {
  const styles = useStyles();

  const titleBlock = (
    <View style={titleBelow ? styles.titleBelow : styles.titleCol}>
      {title ? (
        <Text style={styles.title} numberOfLines={titleBelow ? 2 : 1}>
          {title}
        </Text>
      ) : null}
      {subtitle ? (
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View style={[titleBelow ? styles.barCol : null, style]}>
    <View style={[styles.bar, titleBelow ? styles.barRow : null]}>
      <Pressable
        onPress={onClose}
        style={styles.iconBtn}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Close"
      >
        <Icon name="chevron-down" size={28} color={immersiveMediaColors.brandTextOn} />
      </Pressable>

      {titleBelow ? <View style={{ flex: 1 }} /> : titleBlock}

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
    {titleBelow ? titleBlock : null}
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
      barCol: { backgroundColor: "rgba(0,0,0,0.92)" },
      barRow: { paddingBottom: 0 },
      titleBelow: { paddingHorizontal: space.md, paddingBottom: space.sm, paddingTop: 2 },
      titleCol: { flex: 1, minWidth: 0 },
      title: { ...typography.titleSm, color: immersiveMediaColors.brandTextOn },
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
