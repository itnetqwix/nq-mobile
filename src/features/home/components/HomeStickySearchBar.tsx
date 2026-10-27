import React from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { VoiceInputState } from "../../ai/useVoiceInput";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useTheme, themedShadow, useThemeColors, useThemedStyles } from "../../../theme";
import { Icon } from "@/components/ui";
import { haptics } from "../../../lib/haptics";

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  onOpenFilters?: () => void;
  activeFilterCount?: number;
  placeholder?: string;
  embedded?: boolean;
  voiceState?: VoiceInputState;
  onVoicePress?: () => void;
};

/**
 * Discover search — a 48px pill: search icon, input, then one trailing
 * action (clear while typing, otherwise voice) and a filter button.
 */
export function HomeStickySearchBar({
  value,
  onChangeText,
  onOpenFilters,
  activeFilterCount = 0,
  placeholder,
  embedded = false,
  voiceState = "idle",
  onVoicePress,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const [focused, setFocused] = React.useState(false);

  const label =
    placeholder ?? t("homeMarketplace.searchPlaceholder", { defaultValue: "Search experts, sports…" });
  const hasText = value.length > 0;
  const recording = voiceState === "recording";
  const processing = voiceState === "processing";
  const filtersOn = activeFilterCount > 0;

  return (
    <View style={[styles.wrap, embedded && styles.wrapEmbedded]}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: c.surfaceElevated,
            borderColor: focused ? c.brandAccent : c.border,
            borderWidth: focused ? 1.5 : 1,
          },
        ]}
      >
        <Icon name="search-outline" size={20} color={focused ? c.brandAccent : c.textMuted} />
        <TextInput
          style={[styles.input, { color: c.text }]}
          placeholder={label}
          placeholderTextColor={c.textMuted}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          numberOfLines={1}
          accessibilityLabel={label}
        />

        {hasText ? (
          <Pressable
            onPress={() => onChangeText("")}
            hitSlop={10}
            style={styles.clearBtn}
            accessibilityRole="button"
            accessibilityLabel={t("common.clear", { defaultValue: "Clear search" })}
          >
            <Icon name="close-circle" size={20} color={c.textMuted} />
          </Pressable>
        ) : onVoicePress ? (
          <Pressable
            onPress={() => {
              haptics.press();
              onVoicePress();
            }}
            hitSlop={6}
            style={[styles.roundBtn, recording && { backgroundColor: c.dangerSubtle }]}
            accessibilityRole="button"
            accessibilityLabel={t("homeMarketplace.voice.start", { defaultValue: "Search by voice" })}
          >
            {processing ? (
              <ActivityIndicator size="small" color={c.textMuted} />
            ) : (
              <Icon
                name={recording ? "stop-circle" : "mic"}
                size={20}
                color={recording ? c.danger : c.brandAccent}
              />
            )}
          </Pressable>
        ) : null}

        {onOpenFilters ? (
          <>
            <View style={[styles.divider, { backgroundColor: c.border }]} />
            <Pressable
              style={[
                styles.roundBtn,
                filtersOn && { backgroundColor: c.brandNavy },
              ]}
              onPress={() => {
                haptics.tap();
                onOpenFilters();
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t("traineeDiscover.openFiltersA11y")}
              accessibilityValue={filtersOn ? { text: String(activeFilterCount) } : undefined}
            >
              <Icon
                name="options-outline"
                size={20}
                color={filtersOn ? c.brandTextOn : c.brandNavy}
              />
              {filtersOn ? (
                <View style={[styles.badge, { backgroundColor: c.danger, borderColor: c.surfaceElevated }]}>
                  <Text style={styles.badgeText}>{activeFilterCount}</Text>
                </View>
              ) : null}
            </Pressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

function useStyles() {
  const { scheme } = useTheme();
  const isDark = scheme === "dark";
  return useThemedStyles((palette) =>
    StyleSheet.create({
      wrap: {
        paddingHorizontal: space.md,
        paddingBottom: space.sm,
      },
      wrapEmbedded: {
        paddingTop: space.xs,
        paddingHorizontal: 0,
      },
      bar: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        height: 48,
        borderRadius: radii.pill,
        paddingLeft: space.md,
        paddingRight: 6,
        ...themedShadow("sm", isDark),
      },
      input: {
        flex: 1,
        height: 48,
        fontSize: typography.bodyMd.fontSize,
        fontFamily: typography.bodyMd.fontFamily,
        // Explicit zero padding + full-height box keeps the text and the
        // placeholder vertically centred on both platforms.
        paddingVertical: 0,
        ...Platform.select({
          android: { textAlignVertical: "center" as const, includeFontPadding: false },
          default: {},
        }),
      },
      clearBtn: {
        width: 32,
        height: 32,
        alignItems: "center",
        justifyContent: "center",
      },
      roundBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.brandSubtle,
      },
      divider: {
        width: StyleSheet.hairlineWidth,
        height: 20,
      },
      badge: {
        position: "absolute",
        top: -3,
        right: -3,
        minWidth: 16,
        height: 16,
        borderRadius: 8,
        borderWidth: 1.5,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 3,
      },
      badgeText: { ...typography.micro, color: palette.brandTextOn },
    })
  );
}
