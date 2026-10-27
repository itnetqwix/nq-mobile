import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { space, useThemeColors } from "../../theme";

export type StickyBarProps = {
  children: React.ReactNode;
  /** Horizontal padding; pass 0 when the child already pads itself. */
  gutter?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Wrapper for the one control that should stay pinned while a list scrolls
 * (tab switcher, filter row). It has an opaque background so rows never show
 * through, and a hairline under it. Use it as a sticky row in a FlashList
 * (`stickyHeaderIndices`) — pin controls, not titles or banners.
 */
export function StickyBar({ children, gutter = space.md, style }: StickyBarProps) {
  const c = useThemeColors();
  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: c.background, borderBottomColor: c.border, paddingHorizontal: gutter },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingVertical: space.xs, borderBottomWidth: StyleSheet.hairlineWidth },
});
