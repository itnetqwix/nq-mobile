import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { Icon } from "@/components/ui";

type Props = {
  /** First day of the visible month. */
  monthAnchor: Date;
  selectedDate: string | null;
  sessionDates: Set<string>;
  onMonthChange: (delta: number) => void;
  onSelectDate: (key: string | null) => void;
  todayKey: string;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
};

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function dateKey(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const DAY_LABEL_KEYS = [
  "sessions.calendar.daySun",
  "sessions.calendar.dayMon",
  "sessions.calendar.dayTue",
  "sessions.calendar.dayWed",
  "sessions.calendar.dayThu",
  "sessions.calendar.dayFri",
  "sessions.calendar.daySat",
] as const;

export function SessionsCalendar({
  monthAnchor,
  selectedDate,
  sessionDates,
  onMonthChange,
  onSelectDate,
  todayKey,
  collapsed = false,
  onToggleCollapsed,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();

  const { weeks, monthTitle } = useMemo(() => {
    const year = monthAnchor.getFullYear();
    const month = monthAnchor.getMonth();
    const first = new Date(year, month, 1);
    const last = new Date(year, month + 1, 0);
    const startPad = first.getDay();
    const totalDays = last.getDate();

    const cells: Array<{ key: string; day: number; inMonth: boolean; date: Date } | null> = [];
    for (let i = 0; i < startPad; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      const date = new Date(year, month, d);
      cells.push({ key: dateKey(date), day: d, inMonth: true, date });
    }
    while (cells.length % 7 !== 0) cells.push(null);

    const weekRows: Array<Array<(typeof cells)[0]>> = [];
    for (let i = 0; i < cells.length; i += 7) {
      weekRows.push(cells.slice(i, i + 7));
    }

    const title = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    return { weeks: weekRows, monthTitle: title };
  }, [monthAnchor]);

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Pressable
          onPress={() => onMonthChange(-1)}
          hitSlop={12}
          style={styles.navBtn}
          accessibilityRole="button"
          accessibilityLabel={t("sessions.calendar.prevMonth")}
        >
          <Icon name="chevron-back" size={22} color={c.brandNavy} />
        </Pressable>
        <Pressable
          style={styles.monthTitleWrap}
          onPress={onToggleCollapsed}
          disabled={!onToggleCollapsed}
          accessibilityRole="button"
          accessibilityLabel={
            collapsed ? t("sessions.calendar.expand") : t("sessions.calendar.collapse")
          }
        >
          <Text style={styles.monthTitle}>{monthTitle}</Text>
          {onToggleCollapsed ? (
            <Icon
              name={collapsed ? "chevron-down" : "chevron-up"}
              size={18}
              color={c.brandNavy}
            />
          ) : null}
        </Pressable>
        <Pressable
          onPress={() => onMonthChange(1)}
          hitSlop={12}
          style={styles.navBtn}
          accessibilityRole="button"
          accessibilityLabel={t("sessions.calendar.nextMonth")}
        >
          <Icon name="chevron-forward" size={22} color={c.brandNavy} />
        </Pressable>
      </View>

      {!collapsed ? (
      <View style={styles.quickRow}>
        <Pressable
          style={[styles.quickPill, !selectedDate && styles.quickPillActive]}
          onPress={() => onSelectDate(null)}
          accessibilityRole="button"
          accessibilityState={{ selected: !selectedDate }}
        >
          <Text style={[styles.quickText, !selectedDate && styles.quickTextActive]}>
            {t("sessions.calendar.all")}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.quickPill, selectedDate === todayKey && styles.quickPillActive]}
          onPress={() => onSelectDate(todayKey)}
          accessibilityRole="button"
          accessibilityState={{ selected: selectedDate === todayKey }}
        >
          <Text
            style={[styles.quickText, selectedDate === todayKey && styles.quickTextActive]}
          >
            {t("sessions.calendar.today")}
          </Text>
        </Pressable>
      </View>
      ) : null}

      {!collapsed ? (
        <>
          <View style={styles.weekHeader}>
            {DAY_LABEL_KEYS.map((key) => (
              <Text key={key} style={styles.weekLabel}>
                {t(key)}
              </Text>
            ))}
          </View>

          {weeks.map((week, wi) => (
            <View key={`w-${wi}`} style={styles.weekRow}>
              {week.map((cell, ci) => {
                if (!cell) {
                  return <View key={`e-${wi}-${ci}`} style={styles.dayCell} />;
                }
                const isSelected = selectedDate === cell.key;
                const isToday = cell.key === todayKey;
                const hasSession = sessionDates.has(cell.key);
                return (
                  <Pressable
                    key={cell.key}
                    style={[
                      styles.dayCell,
                      isSelected && styles.daySelected,
                      isToday && !isSelected && styles.dayToday,
                    ]}
                    onPress={() => onSelectDate(isSelected ? null : cell.key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`${cell.date.toLocaleDateString(undefined, {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    })}${
                      hasSession
                        ? `, ${t("sessions.calendar.hasSessions", { defaultValue: "has sessions" })}`
                        : ""
                    }`}
                  >
                    <Text
                      style={[
                        styles.dayNum,
                        isSelected && styles.dayNumSelected,
                        isToday && !isSelected && styles.dayNumToday,
                      ]}
                    >
                      {cell.day}
                    </Text>
                    {hasSession ? (
                      <View style={[styles.dot, isSelected && styles.dotSelected]} />
                    ) : (
                      <View style={styles.dotPlaceholder} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      wrap: {
        backgroundColor: c.surfaceElevated,
        marginHorizontal: space.md,
        marginTop: space.sm,
        marginBottom: space.sm,
        borderRadius: radii.xl,
        borderWidth: 1,
        borderColor: c.border,
        paddingBottom: space.sm,
        overflow: "hidden",
      },
      header: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: space.md,
        paddingTop: space.sm,
        paddingBottom: space.xs,
      },
      navBtn: {
        width: layout.minTapTarget,
        height: layout.minTapTarget,
        borderRadius: layout.minTapTarget / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: c.surfaceMuted ?? c.surface,
      },
      monthTitleWrap: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        paddingVertical: 4,
      },
      monthTitle: { ...typography.titleSm, color: c.brandNavy },
      quickRow: {
        flexDirection: "row",
        gap: space.sm,
        paddingHorizontal: space.md,
        paddingBottom: space.sm,
      },
      quickPill: {
        minHeight: layout.minTapTarget,
        justifyContent: "center",
        paddingHorizontal: space.md,
        borderRadius: radii.pill,
        backgroundColor: c.surfaceMuted ?? c.surface,
        borderWidth: 1,
        borderColor: c.border,
      },
      quickPillActive: {
        backgroundColor: c.brandNavy,
        borderColor: c.brandNavy,
      },
      quickText: { ...typography.label, color: c.textMuted },
      quickTextActive: { color: c.brandTextOn },
      weekHeader: {
        flexDirection: "row",
        paddingHorizontal: space.sm,
        marginBottom: 4,
      },
      weekLabel: {
        flex: 1,
        textAlign: "center",
        ...typography.captionStrong,
        color: c.textMuted,
      },
      weekRow: { flexDirection: "row", paddingHorizontal: space.sm },
      dayCell: {
        flex: 1,
        minHeight: layout.minTapTarget,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: radii.md,
        margin: 2,
      },
      daySelected: { backgroundColor: c.brandNavy },
      dayToday: { borderWidth: 1.5, borderColor: c.brandNavy },
      dayNum: { ...typography.label, color: c.text },
      dayNumSelected: { color: c.brandTextOn },
      dayNumToday: { color: c.brandNavy },
      dot: {
        width: 5,
        height: 5,
        borderRadius: 3,
        backgroundColor: c.brandAccent,
        marginTop: 2,
      },
      dotSelected: { backgroundColor: c.brandTextOn },
      dotPlaceholder: { width: 5, height: 5, marginTop: 2 },
    })
  );
}
