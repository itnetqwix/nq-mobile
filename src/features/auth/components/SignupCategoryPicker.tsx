import { Ionicons } from "@expo/vector-icons";
import React, { useMemo } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAppTranslation } from "../../../i18n/useAppTranslation";
import { getCategoryIcon } from "../../../lib/categoryIcons";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";

const SKIP = new Set(["choose category"]);

type Props = {
  categories: string[];
  selected: string | null;
  onSelect: (category: string) => void;
  loading?: boolean;
};

export function SignupCategoryPicker({
  categories,
  selected,
  onSelect,
  loading,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const items = useMemo(
    () =>
      categories
        .map((item) => item.trim())
        .filter((item) => item.length > 0 && !SKIP.has(item.toLowerCase())),
    [categories]
  );

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={c.brandNavy} />
      </View>
    );
  }

  if (!items.length) {
    return <Text style={styles.empty}>{t("auth.categoriesLoadFailed")}</Text>;
  }

  return (
    <View style={styles.grid}>
      {items.map((item) => {
        const active = selected === item;
        const icon = getCategoryIcon(item);
        return (
          <Pressable
            key={item}
            onPress={() => onSelect(item)}
            style={[styles.tile, active && styles.tileActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item}
          >
            <View style={[styles.iconWrap, active && styles.iconWrapActive]}>
              <Ionicons
                name={icon}
                size={22}
                color={active ? c.brandTextOn : c.brandNavy}
              />
            </View>
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={2}>
              {item}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      grid: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: space.sm,
        paddingBottom: space.md,
      },
      tile: {
        width: "31%",
        minWidth: 96,
        alignItems: "center",
        paddingVertical: 10,
        paddingHorizontal: 4,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.surfaceElevated,
      },
      tileActive: {
        borderColor: c.brandAccent,
        backgroundColor: c.brandAccentSubtle,
      },
      iconWrap: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: c.surfaceMuted,
        marginBottom: 6,
      },
      iconWrapActive: {
        backgroundColor: c.brandNavy,
      },
      label: {
        ...typography.caption,
        color: c.textSecondary,
        fontWeight: "600",
        textAlign: "center",
        fontSize: 11,
        lineHeight: 14,
      },
      labelActive: { color: c.brandNavy },
      loading: { paddingVertical: space.xl, alignItems: "center" },
      empty: { ...typography.bodySm, color: c.textMuted, textAlign: "center" },
    })
  );
}
