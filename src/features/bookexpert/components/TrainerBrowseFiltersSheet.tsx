import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { haptics } from "../../../lib/haptics";
import { useQuery } from "@tanstack/react-query";
import { Button, Chip, CloseButton } from "../../../components/ui";
import { fetchSportCategories } from "../../auth/api/masterApi";
import { type AppColors, radii, space, typography, useThemeColors } from "../../../theme";
import {
  countActiveFilters,
  DEFAULT_BROWSE_FILTERS,
  PRICE_FILTER_OPTIONS,
  RATING_FILTER_OPTIONS,
  type TrainerBrowseFilters,
} from "../lib/trainerBrowseConstants";
import { groupCategoriesAlphabetically } from "../lib/trainerUtils";
import { Icon } from "@/components/ui";
import { pageSheetPaddingTop } from "../../../lib/ui/useOverlaySheetStyles";
import { queryKeys } from "../../../lib/queryKeys";

const SORT_OPTIONS: { key: TrainerBrowseFilters["sortBy"]; label: string }[] = [
  { key: "name", label: "Name (A–Z)" },
  { key: "rating", label: "Top rated" },
  { key: "next_available", label: "Next available" },
  { key: "hourly_rate", label: "Price: low to high" },
  { key: "hourly_rate_desc", label: "Price: high to low" },
];

/** Role + selected state + haptic for a filter option (radio/checkbox semantics). */
function optionProps(
  active: boolean,
  label: string,
  role: "radio" | "checkbox",
  onToggle: () => void
) {
  return {
    accessibilityRole: role,
    accessibilityLabel: label,
    accessibilityState: role === "radio" ? { selected: active } : { checked: active },
    onPress: () => {
      haptics.select();
      onToggle();
    },
  } as const;
}

type Props = {
  visible: boolean;
  value: TrainerBrowseFilters;
  onApply: (next: TrainerBrowseFilters) => void;
  onDismiss: () => void;
};

export function TrainerBrowseFiltersSheet({ visible, value, onApply, onDismiss }: Props) {
  const themeColors = useThemeColors();
  const styles = useMemo(() => makeStyles(themeColors), [themeColors]);
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<TrainerBrowseFilters>(value);

  const { data: masterCategories = [] } = useQuery({
    queryKey: queryKeys.master.sportCategories,
    queryFn: fetchSportCategories,
    staleTime: 300_000,
    enabled: visible,
  });

  const categorySections = useMemo(
    () => groupCategoriesAlphabetically(masterCategories),
    [masterCategories]
  );

  useEffect(() => {
    if (visible) setDraft(value);
  }, [visible, value]);

  const toggleCategory = (cat: string) => {
    setDraft((prev) => {
      const has = prev.selectedCategories.includes(cat);
      return {
        ...prev,
        selectedCategories: has
          ? prev.selectedCategories.filter((c) => c !== cat)
          : [...prev.selectedCategories, cat],
      };
    });
  };

  const activeCount = countActiveFilters(draft);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onDismiss}>
      <View style={[styles.root, { paddingTop: pageSheetPaddingTop(insets) }]}>
        <View style={styles.header}>
          <CloseButton onPress={onDismiss} accessibilityLabel="Close filters" />
          <Text style={styles.headerTitle} accessibilityRole="header">Filters</Text>
          <Pressable
            onPress={() => setDraft(DEFAULT_BROWSE_FILTERS)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear all filters"
          >
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionLabel}>Sort by</Text>
          <View style={styles.chipWrap}>
            {SORT_OPTIONS.map((opt) => (
              <Chip
                key={opt.key}
                label={opt.label}
                accessibilityRole="radio"
                selected={draft.sortBy === opt.key}
                onPress={() => setDraft((p) => ({ ...p, sortBy: opt.key }))}
              />
            ))}
          </View>

          <Text style={styles.sectionLabel}>Price per hour</Text>
          <View style={styles.chipWrap}>
            {PRICE_FILTER_OPTIONS.map((opt) => (
              <Chip
                key={opt.key}
                label={opt.label}
                accessibilityRole="radio"
                selected={draft.priceKey === opt.key}
                onPress={() => setDraft((p) => ({ ...p, priceKey: opt.key }))}
              />
            ))}
          </View>

          <Text style={styles.sectionLabel}>Rating</Text>
          <View style={styles.chipWrap}>
            {RATING_FILTER_OPTIONS.map((opt) => (
              <Chip
                key={opt.key}
                label={opt.label}
                accessibilityRole="radio"
                selected={draft.ratingKey === opt.key}
                onPress={() => setDraft((p) => ({ ...p, ratingKey: opt.key }))}
              />
            ))}
          </View>

          <Pressable
            style={[styles.onlineRow, draft.onlineOnly && styles.onlineRowActive]}
            {...optionProps(draft.onlineOnly, "Online coaches only", "checkbox", () =>
              setDraft((p) => ({ ...p, onlineOnly: !p.onlineOnly }))
            )}
          >
            <Icon
              name={draft.onlineOnly ? "checkmark-circle" : "ellipse-outline"}
              size={22}
              color={draft.onlineOnly ? themeColors.brandNavy : themeColors.textMuted}
            />
            <Text style={styles.onlineLabel}>Online coaches only</Text>
          </Pressable>

          <Pressable
            style={[styles.onlineRow, draft.hasOpenSlots && styles.onlineRowActive]}
            {...optionProps(draft.hasOpenSlots, "Has open slots", "checkbox", () =>
              setDraft((p) => ({ ...p, hasOpenSlots: !p.hasOpenSlots }))
            )}
          >
            <Icon
              name={draft.hasOpenSlots ? "checkmark-circle" : "ellipse-outline"}
              size={22}
              color={draft.hasOpenSlots ? themeColors.brandNavy : themeColors.textMuted}
            />
            <Text style={styles.onlineLabel}>Has open slots</Text>
          </Pressable>

          <Text style={styles.sectionLabel}>Categories</Text>
          {draft.selectedCategories.length > 0 && (
            <View style={styles.selectedRow}>
              {draft.selectedCategories.map((cat) => (
                <Pressable
                  key={cat}
                  style={styles.selectedChip}
                  onPress={() => toggleCategory(cat)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${cat}`}
                >
                  <Text style={styles.selectedChipText}>{cat}</Text>
                  <Icon name="close" size={14} color={themeColors.brandNavy} />
                </Pressable>
              ))}
            </View>
          )}
          {categorySections.length === 0 ? (
            <Text style={styles.emptyCats}>Categories loading…</Text>
          ) : (
            categorySections.map((section) => (
              <View key={section.title} style={styles.catSection}>
                <Text style={styles.catSectionTitle}>{section.title}</Text>
                <View style={styles.chipWrap}>
                  {section.data.map((cat) => {
                    const active = draft.selectedCategories.includes(cat);
                    return (
                      <Chip
                        key={cat}
                        label={cat}
                        accessibilityRole="checkbox"
                        selected={active}
                        onPress={() => toggleCategory(cat)}
                      />
                    );
                  })}
                </View>
              </View>
            ))
          )}
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
          <Button
            label={activeCount > 0 ? `Show coaches (${activeCount} filter${activeCount > 1 ? "s" : ""})` : "Show coaches"}
            onPress={() => {
              onApply(draft);
              onDismiss();
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

function makeStyles(colors: AppColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.surface },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: space.md,
      paddingVertical: space.smd,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    headerTitle: { ...typography.titleSm, color: colors.textHeading },
    clearText: { ...typography.label, color: colors.brandNavy },
    scroll: { flex: 1 },
    scrollContent: { padding: space.md, paddingBottom: space.xl },
    sectionLabel: {
      ...typography.label,
      color: colors.textMuted,
      marginTop: space.md,
      marginBottom: space.sm,
      textTransform: "uppercase",
      letterSpacing: 0.6,
    },
    chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    onlineRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.smd,
      marginTop: space.md,
      padding: space.md,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceElevated,
    },
    onlineRowActive: { borderColor: colors.brandNavy, backgroundColor: `${colors.brandNavy}08` },
    onlineLabel: { ...typography.bodyMdStrong, color: colors.text },
    selectedRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginBottom: space.sm },
    selectedChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.xs,
      paddingHorizontal: space.smd,
      paddingVertical: space.sm,
      borderRadius: radii.pill,
      backgroundColor: `${colors.brandNavy}12`,
    },
    selectedChipText: { ...typography.captionStrong, color: colors.brandNavy },
    catSection: { marginBottom: space.sm },
    catSectionTitle: { ...typography.subtitle, color: colors.textHeading, marginBottom: space.sm },
    emptyCats: { ...typography.bodySm, color: colors.textMuted },
    footer: {
      paddingHorizontal: space.md,
      paddingTop: space.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surfaceElevated,
    },
  });
}
