import React, { useState } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import {
  A11Y_MAX_FONT_SIZE_MULTIPLIER,
  fieldAccessibilityProps,
} from "../../lib/a11y";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";

export type FormFieldProps = TextInputProps & {
  /** Forwarded to the inner TextInput (React 19 ref-as-prop), e.g. for focus chaining. */
  ref?: React.Ref<TextInput>;
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  /** Show a leading icon/badge slot. */
  leading?: React.ReactNode;
  /** Show a trailing slot (e.g. eye toggle, clear button). */
  trailing?: React.ReactNode;
  /**
   * Optional slot rendered immediately after the label text (e.g. a
   * `HelpBubble` explaining the field). Sits on the same baseline as
   * the label so it doesn't bloat the row.
   */
  labelAdornment?: React.ReactNode;
};

/** Tokenised text input — replaces ad-hoc `TextInput` wrappers across forms. */
export function FormField({
  label,
  hint,
  error,
  required,
  containerStyle,
  inputStyle,
  leading,
  trailing,
  labelAdornment,
  onFocus,
  onBlur,
  accessibilityLabel,
  accessibilityHint,
  maxFontSizeMultiplier,
  ...rest
}: FormFieldProps) {
  const c = useThemeColors();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? c.danger : focused ? c.brandAccent : c.inputBorder;
  const a11y = fieldAccessibilityProps({
    label,
    hint,
    error,
    required,
    accessibilityLabel,
    accessibilityHint,
  });

  const styles = useThemedStyles((colors) =>
    StyleSheet.create({
      wrap: { width: "100%" },
      label: { color: colors.text, marginBottom: 6 },
      labelRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginBottom: 6,
      },
      inputWrap: {
        flexDirection: "row",
        alignItems: "center",
        borderWidth: 1,
        borderRadius: radii.md,
        paddingHorizontal: space.sm,
        backgroundColor: colors.input,
      },
      adornment: {
        paddingHorizontal: 4,
        alignItems: "center",
        justifyContent: "center",
      },
    })
  );

  return (
    <View style={[styles.wrap, containerStyle]}>
      {label ? (
        labelAdornment ? (
          <View style={styles.labelRow}>
            <Text
              style={[typography.label, styles.label, { marginBottom: 0 }]}
              maxFontSizeMultiplier={A11Y_MAX_FONT_SIZE_MULTIPLIER}
              accessibilityElementsHidden
              importantForAccessibility="no"
            >
              {label}
              {required ? <Text style={{ color: c.danger }}> *</Text> : null}
            </Text>
            {labelAdornment}
          </View>
        ) : (
          <Text
            style={[typography.label, styles.label]}
            maxFontSizeMultiplier={A11Y_MAX_FONT_SIZE_MULTIPLIER}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {label}
            {required ? <Text style={{ color: c.danger }}> *</Text> : null}
          </Text>
        )
      ) : null}

      <View style={[styles.inputWrap, { borderColor }]}>
        {leading ? <View style={styles.adornment}>{leading}</View> : null}
        <TextInput
          placeholderTextColor={c.textMuted}
          {...rest}
          accessibilityLabel={a11y.accessibilityLabel}
          accessibilityHint={a11y.accessibilityHint}
          maxFontSizeMultiplier={
            maxFontSizeMultiplier ?? a11y.maxFontSizeMultiplier
          }
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            {
              fontSize: typography.bodyMd.fontSize,
              fontWeight: typography.bodyMd.fontWeight,
              fontFamily: typography.bodyMd.fontFamily,
              letterSpacing: typography.bodyMd.letterSpacing,
              color: c.text,
              flex: 1,
              paddingVertical: space.sm,
            },
            Platform.OS === "android" && !rest.multiline && { textAlignVertical: "center" },
            inputStyle,
          ]}
        />
        {trailing ? <View style={styles.adornment}>{trailing}</View> : null}
      </View>

      {error ? (
        <Text
          style={[typography.caption, { color: c.danger, marginTop: 4 }]}
          accessibilityRole="text"
          accessibilityLiveRegion="polite"
          maxFontSizeMultiplier={A11Y_MAX_FONT_SIZE_MULTIPLIER}
        >
          {error}
        </Text>
      ) : hint ? (
        <Text
          style={[typography.caption, { color: c.textMuted, marginTop: 4 }]}
          maxFontSizeMultiplier={A11Y_MAX_FONT_SIZE_MULTIPLIER}
        >
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
