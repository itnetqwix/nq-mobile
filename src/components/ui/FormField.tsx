import React, { useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import {
  A11Y_MAX_FONT_SIZE_MULTIPLIER,
  fieldAccessibilityProps,
} from "../../lib/a11y";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import {
  durations,
  radii,
  space,
  typography,
  useThemeColors,
  useThemedStyles,
} from "../../theme";
import { Icon } from "./Icon";

export type FormFieldProps = TextInputProps & {
  /** Forwarded to the inner TextInput (React 19 ref-as-prop), e.g. for focus chaining. */
  ref?: React.Ref<TextInputInstance>;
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
  /**
   * Show a clear (×) button while the field is focused and has text.
   * Needs a controlled `value` and an `onChangeText` handler.
   */
  clearable?: boolean;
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
  clearable,
  onFocus,
  onBlur,
  accessibilityLabel,
  accessibilityHint,
  maxFontSizeMultiplier,
  ...rest
}: FormFieldProps) {
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();
  const [focused, setFocused] = useState(false);

  // 0 = idle, 1 = focused. The border colour eases between them instead of
  // snapping; error colour still wins and is applied on top.
  const focusAnim = useSharedValue(0);
  const shakeX = useSharedValue(0);
  React.useEffect(() => {
    focusAnim.value = reduceMotion
      ? focused
        ? 1
        : 0
      : withTiming(focused ? 1 : 0, { duration: durations.base });
  }, [focused, reduceMotion, focusAnim]);

  // Shake once each time an error message appears (not on every keystroke
  // while it stays the same).
  const hadError = React.useRef(false);
  React.useEffect(() => {
    const hasError = !!error;
    if (hasError && !hadError.current && !reduceMotion) {
      shakeX.value = withSequence(
        withTiming(-6, { duration: 50 }),
        withTiming(6, { duration: 50 }),
        withTiming(-4, { duration: 50 }),
        withTiming(0, { duration: 50 })
      );
    }
    hadError.current = hasError;
  }, [error, reduceMotion, shakeX]);

  const wrapAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
    borderColor: interpolateColor(
      focusAnim.value,
      [0, 1],
      [c.inputBorder, c.brandAccent]
    ),
  }));
  const hasValue = typeof rest.value === "string" && rest.value.length > 0;
  const showClear = !!clearable && focused && hasValue && !!rest.onChangeText;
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

      <Animated.View
        style={[
          styles.inputWrap,
          wrapAnimStyle,
          error ? { borderColor: c.danger } : null,
        ]}
      >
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
            Platform.OS === "android" && { textAlignVertical: rest.multiline ? "top" : "center" },
            inputStyle,
          ]}
        />
        {showClear ? (
          <Pressable
            onPress={() => rest.onChangeText?.("")}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Clear text"
            style={styles.adornment}
          >
            <Icon name="close-circle" size={18} color={c.textMuted} />
          </Pressable>
        ) : null}
        {trailing ? <View style={styles.adornment}>{trailing}</View> : null}
      </Animated.View>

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
