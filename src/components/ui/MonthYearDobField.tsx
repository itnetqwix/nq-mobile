import React, { useEffect, useMemo, useState } from "react";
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
import { Icon } from "./Icon";

/** Default birth year on signup when the user has not picked one yet. */
export const DEFAULT_SIGNUP_BIRTH_YEAR = "2000";

type Props = {
  value: string;
  onChange: (isoDay1: string) => void;
  label?: string;
  required?: boolean;
  /** Prefill year when empty (signup). Pass "" in profile edit for Year placeholder. */
  defaultYear?: string;
};

/**
 * Month + year only. Local picks so selecting one does not wipe the other.
 * Emits YYYY-MM-01 when both are set.
 */
export function MonthYearDobField({
  value,
  onChange,
  label,
  required,
  defaultYear = DEFAULT_SIGNUP_BIRTH_YEAR,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const [open, setOpen] = useState<"month" | "year" | null>(null);
  const fromValue = toMonthYearValue(value);
  const [month, setMonth] = useState(() => fromValue.split("-")[1] || "");
  const [year, setYear] = useState(
    () => fromValue.split("-")[0] || defaultYear
  );
  const years = useMemo(() => dobYearOptions(), []);
  const displayYear = year || defaultYear;
  const monthLabel =
    DOB_MONTH_OPTIONS.find((m) => m.value === month)?.label ??
    t("auth.birthMonth", { defaultValue: "Month" });

  useEffect(() => {
    const next = toMonthYearValue(value);
    if (!next) return;
    const [y, m] = next.split("-");
    if (y) setYear(y);
    if (m) setMonth(m);
  }, [value]);

  function emit(nextYear: string, nextMonth: string) {
    const y = nextYear || defaultYear;
    setYear(y);
    setMonth(nextMonth);
    if (!y || !nextMonth) {
      onChange("");
      return;
    }
    onChange(`${y}-${nextMonth}-01`);
  }

  // Heal: year default shown + month picked must reach parent.
  useEffect(() => {
    const y = year || defaultYear;
    if (!y || !month) return;
    if (toMonthYearValue(value) === `${y}-${month}`) return;
    onChange(`${y}-${month}-01`);
  }, [month, year, defaultYear, value, onChange]);

  return (
    <View style={styles.wrap}>
      <Text style={[typography.label, { color: c.textSecondary, marginBottom: space.xs }]}>
        {label ?? t("auth.dateOfBirth", { defaultValue: "Date of birth" })}
        {required ? <Text style={{ color: c.danger }}> *</Text> : null}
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
          <Icon name="chevron-down" size={18} color={c.textMuted} />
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
          <Text
            style={[
              typography.bodyMd,
              { color: displayYear ? c.text : c.textMuted, flex: 1 },
            ]}
          >
            {displayYear || t("auth.birthYear", { defaultValue: "Year" })}
          </Text>
          <Icon name="chevron-down" size={18} color={c.textMuted} />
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
          accessible={false}
        >
          <Pressable
            style={[styles.card, { backgroundColor: c.surfaceElevated }]}
            onPress={(e) => e.stopPropagation()}
            accessible={false}
            onAccessibilityEscape={() => setOpen(null)}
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
                        emit(year || defaultYear, item.value);
                        setOpen(null);
                      }}
                      style={[styles.opt, on && { backgroundColor: c.brandAccentSubtle }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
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
                  years.findIndex((y) => y.value === (year || defaultYear))
                )}
                getItemLayout={(_, index) => ({
                  length: 48,
                  offset: 48 * index,
                  index,
                })}
                renderItem={({ item }) => {
                  const on = item.value === (year || defaultYear);
                  return (
                    <Pressable
                      onPress={() => {
                        haptics.select();
                        emit(item.value, month);
                        setOpen(null);
                      }}
                      style={[styles.opt, on && { backgroundColor: c.brandAccentSubtle }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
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
