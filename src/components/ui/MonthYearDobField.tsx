import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  DOB_MONTH_OPTIONS,
  dobYearOptions,
  toMonthYearValue,
} from "../../features/auth/lib/agePolicy";
import { haptics } from "../../lib/haptics";
import { radii, space, typography, useThemeColors } from "../../theme";

type Props = {
  value: string;
  onChange: (isoDay1: string) => void;
  label?: string;
};

/**
 * Month + year only. Emits YYYY-MM-01 for signup / profile APIs.
 */
export function MonthYearDobField({ value, onChange, label }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const [open, setOpen] = useState<"month" | "year" | null>(null);
  const monthYear = toMonthYearValue(value);
  const [year = "", month = ""] = monthYear ? monthYear.split("-") : ["", ""];
  const years = useMemo(() => dobYearOptions(), []);
  const monthLabel =
    DOB_MONTH_OPTIONS.find((m) => m.value === month)?.label ??
    t("auth.birthMonth", { defaultValue: "Month" });

  function emit(nextYear: string, nextMonth: string) {
    if (!nextYear || !nextMonth) {
      onChange("");
      return;
    }
    onChange(`${nextYear}-${nextMonth}-01`);
  }

  return (
    <View style={styles.wrap}>
      <Text style={[typography.labelMd, { color: c.textSecondary, marginBottom: space.xs }]}>
        {label ?? t("auth.dateOfBirth", { defaultValue: "Date of birth" })}
      </Text>
      <View style={styles.row}>
        <Pressable
          onPress={() => setOpen("month")}
          style={[
            styles.chip,
            { backgroundColor: c.surfaceMuted, borderColor: c.border },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t("auth.birthMonth", { defaultValue: "Birth month" })}
        >
          <Text style={[typography.bodyMd, { color: month ? c.text : c.textMuted, flex: 1 }]}>
            {month ? monthLabel : t("auth.birthMonth", { defaultValue: "Month" })}
          </Text>
          <Ionicons name="chevron-down" size={18} color={c.textMuted} />
        </Pressable>
        <Pressable
          onPress={() => setOpen("year")}
          style={[
            styles.chip,
            { backgroundColor: c.surfaceMuted, borderColor: c.border },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t("auth.birthYear", { defaultValue: "Birth year" })}
        >
          <Text style={[typography.bodyMd, { color: year ? c.text : c.textMuted, flex: 1 }]}>
            {year || t("auth.birthYear", { defaultValue: "Year" })}
          </Text>
          <Ionicons name="chevron-down" size={18} color={c.textMuted} />
        </Pressable>
      </View>

      <Modal
        visible={open != null}
        animationType="fade"
        transparent
        onRequestClose={() => setOpen(null)}
      >
        <Pressable
          style={[styles.backdrop, { backgroundColor: c.overlay }]}
          onPress={() => setOpen(null)}
        >
          <Pressable
            style={[styles.card, { backgroundColor: c.surfaceElevated }]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={[typography.titleSm, { color: c.text, marginBottom: space.sm }]}>
              {open === "month"
                ? t("auth.birthMonth", { defaultValue: "Month" })
                : t("auth.birthYear", { defaultValue: "Year" })}
            </Text>
            {open === "month" ? (
              <FlatList
                data={[...DOB_MONTH_OPTIONS]}
                keyExtractor={(item) => item.value}
                style={{ maxHeight: 360 }}
                renderItem={({ item }) => {
                  const on = item.value === month;
                  return (
                    <Pressable
                      onPress={() => {
                        haptics.select();
                        emit(year, item.value);
                        setOpen(null);
                      }}
                      style={[styles.opt, on && { backgroundColor: c.brandAccentSubtle }]}
                    >
                      <Text
                        style={[
                          typography.bodyMd,
                          { color: on ? c.brandNavy : c.text, fontWeight: on ? "700" : "500" },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                }}
              />
            ) : (
              <FlatList
                data={years}
                keyExtractor={(item) => item.value}
                style={{ maxHeight: 360 }}
                initialScrollIndex={Math.max(
                  0,
                  years.findIndex((y) => y.value === year)
                )}
                getItemLayout={(_, index) => ({
                  length: 48,
                  offset: 48 * index,
                  index,
                })}
                renderItem={({ item }) => {
                  const on = item.value === year;
                  return (
                    <Pressable
                      onPress={() => {
                        haptics.select();
                        emit(item.value, month);
                        setOpen(null);
                      }}
                      style={[styles.opt, on && { backgroundColor: c.brandAccentSubtle }]}
                    >
                      <Text
                        style={[
                          typography.bodyMd,
                          { color: on ? c.brandNavy : c.text, fontWeight: on ? "700" : "500" },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                }}
              />
            )}
            <Pressable
              onPress={() => setOpen(null)}
              style={[styles.closeBtn, { backgroundColor: c.surfaceMuted }]}
            >
              <Text style={[typography.bodyMd, { fontWeight: "700", color: c.textSecondary }]}>
                {t("common.close")}
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%" },
  row: { flexDirection: "row", gap: space.sm },
  chip: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
  },
  backdrop: { flex: 1, justifyContent: "center", padding: space.lg },
  card: { borderRadius: radii.lg, padding: space.md },
  opt: {
    minHeight: 48,
    paddingHorizontal: space.sm,
    justifyContent: "center",
    borderRadius: radii.sm,
  },
  closeBtn: {
    marginTop: space.sm,
    borderRadius: radii.md,
    paddingVertical: space.sm,
    alignItems: "center",
  },
});
