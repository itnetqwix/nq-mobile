import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Button, Icon, Sheet } from "../../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";
import { queryKeys } from "../../../../lib/queryKeys";
import { radii, space, typography, useThemeColors } from "../../../../theme";
import {
  fetchClipTaxonomy,
  updateLockerClip,
  type LockerClip,
  type LockerClipUpdate,
} from "../../../clips/api/clipsApi";

type Props = {
  visible: boolean;
  clip: LockerClip | null;
  /** Experts keep their profile sport; only name and sub category are editable. */
  isTrainer: boolean;
  profileCategory?: string;
  onClose: () => void;
  onSaved: (updated: LockerClip) => void;
};

function Chip({
  label,
  active,
  disabled,
  onPress,
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const c = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      style={({ pressed }) => [
        styles.chip,
        {
          borderColor: active ? c.brandNavy : c.border,
          backgroundColor: active ? c.brandSubtle : c.surfaceElevated,
          opacity: disabled ? 0.55 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={[styles.chipText, { color: active ? c.brandNavy : c.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ClipEditSheet({ visible, clip, isTrainer, profileCategory, onClose, onSaved }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: taxonomy, isLoading } = useQuery({
    queryKey: queryKeys.clips.taxonomy,
    queryFn: fetchClipTaxonomy,
    enabled: visible,
    staleTime: 5 * 60_000,
  });
  const categories = useMemo(() => taxonomy?.categories ?? [], [taxonomy]);

  const clipId = String(clip?._id ?? "");
  const initialCategoryId = useMemo(() => {
    if (!clip) return "";
    const byId = clip.category_id ? String(clip.category_id) : "";
    const byName = categories.find(
      (cat) => cat.name.toLowerCase() === String(clip.category ?? "").toLowerCase()
    )?.id;
    const profile = isTrainer
      ? categories.find((cat) => cat.name.toLowerCase() === String(profileCategory ?? "").toLowerCase())?.id
      : undefined;
    return profile ?? (byId || byName || "");
  }, [clip, categories, isTrainer, profileCategory]);
  const initialSubId = clip?.subcategory_id ? String(clip.subcategory_id) : "";
  const initialTitle = String(clip?.title ?? "").trim();

  // Prefill when the sheet opens for a clip (and once the taxonomy has loaded).
  useEffect(() => {
    if (!visible || !clip) return;
    setTitle(String(clip.title ?? ""));
    setCategoryId(initialCategoryId);
    setSubcategoryId(initialSubId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset per clip / taxonomy load
  }, [visible, clipId, initialCategoryId]);

  const selectedCategory = categories.find((cat) => cat.id === categoryId);
  const subcategories = selectedCategory?.subcategories ?? [];
  const trimmed = title.trim();
  const changed =
    trimmed !== initialTitle ||
    (!isTrainer && categoryId !== initialCategoryId) ||
    subcategoryId !== initialSubId;
  const subValid = subcategories.length === 0 || subcategoryId.length > 0;
  const canSave = !!clip && changed && trimmed.length > 0 && subValid && !saving;

  const save = async () => {
    if (!canSave || !clip) return;
    const payload: LockerClipUpdate = {};
    if (trimmed !== initialTitle) payload.title = trimmed;
    if (!isTrainer && categoryId !== initialCategoryId) payload.category_id = categoryId;
    if (subcategoryId !== initialSubId || payload.category_id) {
      payload.subcategory_id = subcategoryId || null;
    }
    setSaving(true);
    try {
      const updated = await updateLockerClip(clipId, payload);
      onSaved({ ...clip, ...payload, ...(updated ?? {}) } as LockerClip);
    } catch (e) {
      Alert.alert(
        t("common.error"),
        getApiErrorMessage(e, t("locker.editFailed", { defaultValue: "Could not save your changes." }))
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={() => (saving ? undefined : onClose())}
      title={t("locker.editClipTitle", { defaultValue: "Edit video" })}
      footer={
        <Button
          label={saving ? t("common.saving", { defaultValue: "Saving…" }) : t("common.save", { defaultValue: "Save changes" })}
          onPress={() => void save()}
          disabled={!canSave}
          loading={saving}
        />
      }
    >
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={[styles.label, { color: c.textMuted }]}>
          {t("locker.editName", { defaultValue: "Name" })}
        </Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          editable={!saving}
          maxLength={200}
          placeholder={t("locker.editNamePlaceholder", { defaultValue: "Video name" })}
          placeholderTextColor={c.textMuted}
          style={[
            styles.input,
            { borderColor: c.border, color: c.text, backgroundColor: c.surfaceElevated },
          ]}
          returnKeyType="done"
          accessibilityLabel={t("locker.editName", { defaultValue: "Name" })}
        />

        <Text style={[styles.label, { color: c.textMuted }]}>
          {t("locker.editSport", { defaultValue: "Sport" })}
        </Text>
        {isLoading ? (
          <ActivityIndicator color={c.brandNavy} style={{ alignSelf: "flex-start" }} />
        ) : isTrainer ? (
          <View style={[styles.locked, { borderColor: c.border, backgroundColor: c.surfaceMuted }]}>
            <Icon name="lock-closed-outline" size={16} color={c.textMuted} />
            <Text style={[styles.lockedText, { color: c.textSecondary }]} numberOfLines={1}>
              {selectedCategory?.name ?? profileCategory ?? String(clip?.category ?? "")}
            </Text>
            <Text style={[styles.lockedHint, { color: c.textMuted }]}>
              {t("locker.editSportLocked", { defaultValue: "Set by your profile" })}
            </Text>
          </View>
        ) : (
          <View style={styles.chips}>
            {categories.map((cat) => (
              <Chip
                key={cat.id}
                label={cat.name}
                active={cat.id === categoryId}
                disabled={saving}
                onPress={() => {
                  if (cat.id !== categoryId) {
                    setCategoryId(cat.id);
                    setSubcategoryId("");
                  }
                }}
              />
            ))}
          </View>
        )}

        {subcategories.length > 0 ? (
          <>
            <Text style={[styles.label, { color: c.textMuted }]}>
              {t("locker.editSubcategory", { defaultValue: "Subcategory" })}
            </Text>
            <View style={styles.chips}>
              {subcategories.map((sub) => (
                <Chip
                  key={sub.id}
                  label={sub.name}
                  active={sub.id === subcategoryId}
                  disabled={saving}
                  onPress={() => setSubcategoryId(sub.id)}
                />
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.sm, paddingBottom: space.md },
  label: { ...typography.captionStrong, marginTop: space.xs },
  input: {
    ...typography.bodyMd,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: space.md,
    minHeight: 48,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  chip: {
    minHeight: 40,
    paddingHorizontal: space.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: "center",
  },
  chipText: { ...typography.labelStrong },
  locked: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: 44,
    paddingHorizontal: space.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  lockedText: { ...typography.bodyMdStrong, flexShrink: 1 },
  lockedHint: { ...typography.caption, marginLeft: "auto" },
});
