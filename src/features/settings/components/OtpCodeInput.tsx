import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance } from "react-native";
import { AppText } from "../../../components/ui";
import { radii, space, useThemeColors } from "../../../theme";

type Props = {
  value: string;
  onChange: (next: string) => void;
  length?: number;
  accessibilityLabel?: string;
  autoFocus?: boolean;
};

/**
 * One-time-code entry shown as separate digit boxes. A hidden TextInput owns
 * the keyboard (so SMS autofill and paste work); the boxes just mirror it.
 */
export function OtpCodeInput({ value, onChange, length = 6, accessibilityLabel, autoFocus }: Props) {
  const c = useThemeColors();
  const inputRef = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(false);
  const activeIndex = Math.min(value.length, length - 1);

  return (
    <Pressable onPress={() => inputRef.current?.focus()} accessible={false}>
      <View style={styles.row}>
        {Array.from({ length }, (_, i) => {
          const digit = value[i];
          const isActive = focused && i === activeIndex;
          return (
            <View
              key={i}
              style={[
                styles.cell,
                {
                  backgroundColor: c.input,
                  borderColor: isActive ? c.brandAccent : digit ? c.borderStrong : c.inputBorder,
                  borderWidth: isActive ? 2 : 1,
                },
              ]}
            >
              <AppText variant="titleLg" style={{ color: c.textHeading }}>
                {digit ?? ""}
              </AppText>
            </View>
          );
        })}
      </View>
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={(v) => onChange(v.replace(/\D/g, "").slice(0, length))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        autoFocus={autoFocus}
        caretHidden
        accessibilityLabel={accessibilityLabel}
        style={styles.hidden}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm },
  cell: {
    flex: 1,
    height: 56,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
  hidden: { position: "absolute", opacity: 0, width: 1, height: 1 },
});
