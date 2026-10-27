import React from "react";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { AppText } from "../../../components/ui";
import { radii, space, typography, useThemeColors } from "../../../theme";

type Props = Pick<TextInputProps, "value" | "onChangeText" | "placeholder" | "accessibilityLabel" | "returnKeyType"> & {
  error?: string;
  /** Prefix shown inside the field, e.g. "$". */
  currencySymbol?: string;
};

/** Big amount entry used by top-up and auto top-up: prefix, display-size digits, inline error. */
export function WalletAmountField({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  returnKeyType,
  error,
  currencySymbol,
}: Props) {
  const c = useThemeColors();
  const hasError = Boolean(error);
  return (
    <View>
      <View
        style={[
          styles.field,
          {
            backgroundColor: c.surfaceElevated,
            borderColor: hasError ? c.danger : c.border,
          },
        ]}
      >
        {currencySymbol ? (
          <AppText variant="displaySm" tone="muted" style={styles.symbol}>
            {currencySymbol}
          </AppText>
        ) : null}
        <TextInput
          style={[styles.input, { color: c.textHeading }]}
          keyboardType="decimal-pad"
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={c.textMuted}
          accessibilityLabel={accessibilityLabel ?? placeholder}
          returnKeyType={returnKeyType}
          maxFontSizeMultiplier={1.2}
        />
      </View>
      {error ? (
        <AppText variant="caption" style={{ color: c.danger, marginTop: space.xs }}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: space.md,
    minHeight: 64,
  },
  symbol: { lineHeight: 36 },
  input: { ...typography.displaySm, flex: 1, paddingVertical: space.sm },
});
