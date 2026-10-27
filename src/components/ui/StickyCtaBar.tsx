import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space, themedShadow, useTheme, useThemedStyles } from "../../theme";
import { AppText } from "./AppText";
import { Button, type ButtonProps } from "./Button";

export type StickyCtaBarProps = {
  /** Small caption above the value, e.g. "Total". */
  summaryLabel?: string;
  /** Emphasised value, e.g. a price or "2 sessions". */
  summaryValue?: string;
  primaryLabel: string;
  onPrimaryPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  primaryVariant?: ButtonProps["variant"];
  /** Optional secondary action rendered left of the primary button when there is no summary. */
  secondary?: React.ReactNode;
  /** Set false when the bar sits above a tab bar that already handles the inset. */
  safeAreaBottom?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Bottom-pinned action bar for detail and booking screens: price on the left,
 * one dominant button on the right. Place it as the last child of the screen
 * root, outside the scroll view.
 */
export function StickyCtaBar({
  summaryLabel,
  summaryValue,
  primaryLabel,
  onPrimaryPress,
  loading,
  disabled,
  primaryVariant = "primary",
  secondary,
  safeAreaBottom = true,
  style,
}: StickyCtaBarProps) {
  const insets = useSafeAreaInsets();
  const { scheme } = useTheme();
  const hasSummary = Boolean(summaryValue);
  const styles = useThemedStyles((c) =>
    StyleSheet.create({
      bar: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.smd,
        paddingHorizontal: space.md,
        paddingTop: space.smd,
        backgroundColor: c.surfaceElevated,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.border,
        ...themedShadow("lg", scheme === "dark"),
      },
      summary: { flexShrink: 1, minWidth: 0 },
      action: { flex: 1 },
    })
  );

  return (
    <View
      style={[
        styles.bar,
        { paddingBottom: safeAreaBottom ? Math.max(space.smd, insets.bottom) : space.smd },
        style,
      ]}
    >
      {hasSummary ? (
        <View style={styles.summary}>
          {summaryLabel ? (
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {summaryLabel}
            </AppText>
          ) : null}
          <AppText variant="amountMd" numberOfLines={1}>
            {summaryValue}
          </AppText>
        </View>
      ) : (
        secondary
      )}
      <View style={styles.action}>
        <Button
          label={primaryLabel}
          onPress={onPrimaryPress}
          loading={loading}
          disabled={disabled}
          variant={primaryVariant}
          size="lg"
        />
      </View>
    </View>
  );
}
