import React, { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { space, typography, useThemeColors } from "../../../theme";
import { useSignUpStyles } from "../screens/signUpStyles";
import type { SignUpAvailabilityDay } from "../api/types";

const WEEKDAYS = [
  { key: "monday", short: "Mon" },
  { key: "tuesday", short: "Tue" },
  { key: "wednesday", short: "Wed" },
  { key: "thursday", short: "Thu" },
  { key: "friday", short: "Fri" },
  { key: "saturday", short: "Sat" },
  { key: "sunday", short: "Sun" },
] as const;

type DayKey = (typeof WEEKDAYS)[number]["key"];

export type ExpertAvailabilityDraft = {
  selectedDays: DayKey[];
  startHour: number;
  endHour: number;
  timeZone: string;
};

export function emptyExpertAvailabilityDraft(): ExpertAvailabilityDraft {
  const tz =
    Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";
  return {
    selectedDays: ["monday", "tuesday", "wednesday", "thursday", "friday"],
    startHour: 9,
    endHour: 17,
    timeZone: tz,
  };
}

function toHms(hour: number): string {
  return `${Math.max(0, Math.min(23, hour))}:00:00`;
}

export function draftToAvailableSlots(
  draft: ExpertAvailabilityDraft
): SignUpAvailabilityDay[] {
  if (draft.selectedDays.length === 0) return [];
  if (draft.endHour <= draft.startHour) return [];
  const slot = { start_time: toHms(draft.startHour), end_time: toHms(draft.endHour) };
  return draft.selectedDays.map((day) => ({ day, slots: [slot] }));
}

export function countDraftSlots(draft: ExpertAvailabilityDraft): number {
  return draftToAvailableSlots(draft).reduce((n, d) => n + d.slots.length, 0);
}

/** Curated hours for signup — full schedule fine-tuning lives in Schedule later. */
const HOUR_OPTIONS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

function fmtHour(h: number): string {
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:00 ${period}`;
}

type Props = {
  value: ExpertAvailabilityDraft;
  onChange: (patch: Partial<ExpertAvailabilityDraft>) => void;
};

export function SignupExpertAvailabilityStep({ value, onChange }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useSignUpStyles();

  const toggleDay = (day: DayKey) => {
    const set = new Set(value.selectedDays);
    if (set.has(day)) set.delete(day);
    else set.add(day);
    onChange({
      selectedDays: WEEKDAYS.map((d) => d.key).filter((k) => set.has(k)),
    });
  };

  const startOptions = useMemo(
    () => HOUR_OPTIONS.filter((h) => h < value.endHour),
    [value.endHour]
  );
  const endOptions = useMemo(
    () => HOUR_OPTIONS.filter((h) => h > value.startHour),
    [value.startHour]
  );

  return (
    <View style={{ gap: space.md }}>
      <Text style={styles.sectionLabel}>{t("auth.expertAvailabilityTitle")}</Text>
      <Text style={styles.categoryHint}>{t("auth.expertAvailabilityHint")}</Text>

      <Text style={[typography.caption, { color: c.textMuted }]}>
        {t("auth.timeZoneLabel")}: {value.timeZone}
      </Text>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        {WEEKDAYS.map((d) => {
          const selected = value.selectedDays.includes(d.key);
          return (
            <Pressable
              key={d.key}
              onPress={() => toggleDay(d.key)}
              style={[
                styles.chip,
                { flex: 0, minWidth: 56, paddingVertical: space.sm },
                selected && styles.chipSelected,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text
                style={[
                  styles.chipText,
                  selected && styles.chipTextSelected,
                  { textAlign: "center" },
                ]}
              >
                {d.short}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.sectionLabel}>{t("auth.hoursForSelectedDays")}</Text>
      <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
        {startOptions.map((h) => {
          const selected = h === value.startHour;
          return (
            <Pressable
              key={`s-${h}`}
              onPress={() => onChange({ startHour: h })}
              style={[
                styles.chip,
                { flex: 0, minWidth: 72, paddingVertical: space.sm },
                selected && styles.chipSelected,
              ]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                {fmtHour(h)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[typography.caption, { color: c.textMuted }]}>
        {t("auth.toEnd")}
      </Text>
      <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
        {endOptions.map((h) => {
          const selected = h === value.endHour;
          return (
            <Pressable
              key={`e-${h}`}
              onPress={() => onChange({ endHour: h })}
              style={[
                styles.chip,
                { flex: 0, minWidth: 72, paddingVertical: space.sm },
                selected && styles.chipSelected,
              ]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                {fmtHour(h)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
