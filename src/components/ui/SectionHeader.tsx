import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { space, typography, useThemeColors, useThemedStyles } from "../../theme";

export type SectionHeaderProps = {
  label: string;
  /** Optional one-line description under the heading. */
  subtitle?: string;
  trailing?: React.ReactNode;
  /** `overline` (default, legacy uppercase) or `title` (readable heading). */
  variant?: "overline" | "title";
};

/** Section heading (title + optional subtitle) used above grouped cards. */
export function SectionHeader({ label, subtitle, trailing, variant = "overline" }: SectionHeaderProps) {
  const c = useThemeColors();
  const styles = useThemedStyles(() =>
    StyleSheet.create({
      wrap: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: space.md,
        paddingTop: space.md,
        paddingBottom: space.xs,
      },
      trailing: { marginLeft: "auto" },
    })
  );

  return (
    <View style={styles.wrap}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          accessibilityRole="header"
          style={[
            variant === "title" ? typography.titleSm : typography.overline,
            { color: variant === "title" ? c.text : c.textMuted },
          ]}
        >
          {label}
        </Text>
        {subtitle ? (
          <Text style={[typography.caption, { color: c.textMuted, marginTop: 2 }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}
