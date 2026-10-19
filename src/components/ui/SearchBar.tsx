import React from "react";
import { Pressable, StyleSheet, TextInput, View, type ViewStyle } from "react-native";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { Icon } from "./Icon";

export type SearchBarProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  accessibilityLabel?: string;
  clearLabel?: string;
  onSubmitEditing?: () => void;
  autoFocus?: boolean;
  style?: ViewStyle;
};

/** Single search pill used across screens (min 44px tall, clear button). */
export function SearchBar({
  value,
  onChangeText,
  placeholder = "Search",
  accessibilityLabel,
  clearLabel = "Clear search",
  onSubmitEditing,
  autoFocus,
  style,
}: SearchBarProps) {
  const c = useThemeColors();
  const styles = useThemedStyles((colors) =>
    StyleSheet.create({
      wrap: {
        flexDirection: "row",
        alignItems: "center",
        minHeight: layout.minTapTarget,
        paddingHorizontal: space.md,
        gap: space.sm,
        borderRadius: radii.pill,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        backgroundColor: colors.surfaceMuted,
      },
      input: {
        ...typography.bodyMd,
        flex: 1,
        color: colors.text,
        paddingVertical: space.sm,
      },
      clear: { minWidth: 28, minHeight: 28, alignItems: "center", justifyContent: "center" },
    })
  );

  return (
    <View style={[styles.wrap, style]}>
      <Icon name="search-outline" size={18} color={c.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.textMuted}
        style={styles.input}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        autoFocus={autoFocus}
        onSubmitEditing={onSubmitEditing}
        accessibilityLabel={accessibilityLabel ?? placeholder}
      />
      {value.length > 0 ? (
        <Pressable
          onPress={() => onChangeText("")}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          style={styles.clear}
        >
          <Icon name="close-circle" size={18} color={c.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}
